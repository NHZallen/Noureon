#!/usr/bin/env python3
# The one thing of the browser host that needs root: it moves the memory of a frozen browser to disk, and reads it back all at once before the browser is woken. The service of the host runs
# without those rights (noureon-browser-host.service) and asks here over a socket only its group can open. Two requests, each one line, nothing else is done:
#     park <session id>     the memory of that browser's container goes to swap (only when every swap in use is encrypted)
#     wake <session id>     what of it is on disk is asked back at once (process_madvise), not page by page as it is touched
# The answer is one line, "ok ..." or "no ...". Installed and started by setup-parking.sh as noureon-browser-memory.service.
import ctypes
import grp
import os
import re
import socket
import subprocess

SOCKET = os.environ.get("NOUREON_MEMORY_SOCKET", "/run/noureon-browser-memory/sock")
GROUP = os.environ.get("NOUREON_MEMORY_GROUP", "noureon-browser")
CGROUP = os.environ.get("NOUREON_CGROUP_ROOT", "/sys/fs/cgroup")
PROC = os.environ.get("NOUREON_PROC_ROOT", "/proc")
SWAPS = os.environ.get("NOUREON_SWAPS_FILE", "/proc/swaps")
DOCKER = os.environ.get("NOUREON_DOCKER", "docker")
REQUEST = re.compile(r"^(park|wake) ([A-Za-z0-9][A-Za-z0-9_-]{7,63})\n?$")
CONTAINER = re.compile(r"^[0-9a-f]{64}$")

SYS_PIDFD_OPEN = 434  # the same on x86_64 and arm64
SYS_PROCESS_MADVISE = 440
MADV_WILLNEED = 3


class Refused(Exception):
    pass


class Region(ctypes.Structure):
    _fields_ = [("base", ctypes.c_void_p), ("length", ctypes.c_size_t)]


def group_of(session):
    """The control group of the browser's container, found through its first process. It has to be that container's own group (its name carries the container's id), wherever Docker put it."""
    found = subprocess.run([DOCKER, "inspect", "-f", "{{.State.Pid}} {{.Id}}", f"noureon-browser-{session}"], capture_output=True, text=True, timeout=20)
    pid, _, container = found.stdout.strip().partition(" ")
    if found.returncode != 0 or not pid.isdigit() or pid == "0" or not CONTAINER.match(container):
        raise Refused("no such browser")
    with open(f"{PROC}/{pid}/cgroup") as listing:
        paths = [line.strip()[3:] for line in listing if line.startswith("0::")]
    if not paths or ".." in paths[0] or paths[0].rstrip("/").split("/")[-1] not in (container, f"docker-{container}.scope"):
        raise Refused("not the browser's own group")
    return CGROUP + paths[0]


def encrypted_swap():
    """True when there is swap and all of it is on an encrypted device (a browser's memory holds passwords and may hold a card)."""
    with open(SWAPS) as listing:
        devices = [line.split()[0] for line in listing.read().splitlines()[1:] if line.strip()]
    return bool(devices) and all(os.path.realpath(device).startswith("/dev/dm-") or device.startswith("/dev/dm-") for device in devices)


def read(path):
    with open(path) as file:
        return file.read().strip()


def write(path, text):
    with open(path, "w") as file:
        file.write(text)


def park(group):
    if not encrypted_swap():
        raise Refused("there is no encrypted swap")
    if read(f"{group}/memory.swap.max") == "0":
        write(f"{group}/memory.swap.max", "max")
    for _ in range(3):
        try:
            write(f"{group}/memory.reclaim", read(f"{group}/memory.current"))
        except OSError:
            pass  # (the kernel says so when it could not take all of it; what it could take is gone)
    moved = int(read(f"{group}/memory.swap.current"))
    if moved <= 0:
        raise Refused("nothing went to disk")
    return f"{moved // 1048576} MB on disk"


def processes(group):
    for folder, _, files in os.walk(group):
        if "cgroup.procs" in files:
            for line in read(os.path.join(folder, "cgroup.procs")).split():
                yield int(line)


def regions(pid):
    """What can be read of a process: not reserved address space without access, not devices."""
    with open(f"/proc/{pid}/maps") as maps:
        for line in maps:
            parts = line.split()
            name = parts[5] if len(parts) > 5 else ""
            if "r" not in parts[1] or name.startswith("[v") or (name.startswith("/dev/") and not name.startswith("/dev/shm/")):
                continue
            start, end = (int(value, 16) for value in parts[0].split("-"))
            yield start, end - start


def wake(group):
    libc = ctypes.CDLL(None, use_errno=True)
    libc.syscall.restype = ctypes.c_long
    asked = seen = 0
    for pid in processes(group):
        fd = libc.syscall(SYS_PIDFD_OPEN, ctypes.c_int(pid), ctypes.c_uint(0))
        if fd < 0:
            continue
        seen += 1
        try:
            for start, length in regions(pid):
                region = Region(start, length)
                done = libc.syscall(SYS_PROCESS_MADVISE, ctypes.c_int(fd), ctypes.byref(region), ctypes.c_size_t(1), ctypes.c_int(MADV_WILLNEED), ctypes.c_uint(0))
                asked += max(done, 0)
        except OSError:
            pass  # (a process that ended meanwhile)
        finally:
            os.close(fd)
    if not asked:
        raise Refused("nothing could be asked back")
    return f"asked for {seen} processes"


def answer(line):
    if line == "ping\n":
        return "ok"
    request = REQUEST.match(line)
    if not request:
        return "no such request"
    try:
        group = group_of(request.group(2))
        return f"ok {park(group) if request.group(1) == 'park' else wake(group)}"
    except Refused as refused:
        return f"no {refused}"
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        return f"no {type(error).__name__}"


def main():
    if os.path.exists(SOCKET):
        os.unlink(SOCKET)
    server = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    server.bind(SOCKET)
    os.chown(SOCKET, -1, grp.getgrnam(GROUP).gr_gid)
    os.chmod(SOCKET, 0o660)
    server.listen(8)
    while True:  # (one at a time: two browsers moving at once would only slow each other on the disk)
        connection, _ = server.accept()
        with connection:
            try:
                connection.settimeout(10)
                line = connection.recv(200).decode("ascii", "replace")
                result = answer(line)
                print(f"{line.strip()} -> {result}", flush=True)
                connection.sendall(f"{result}\n".encode())
            except OSError:
                pass


if __name__ == "__main__":
    main()
