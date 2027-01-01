#!/usr/bin/env python3
# Asks the kernel to read back, all at once, what the processes of one control group have on disk, instead of page by page as they touch it (process_madvise with MADV_WILLNEED). Part of the
# measurement in probe-freeze.sh; run as root:  python3 probe-readahead.py /sys/fs/cgroup/<group>
import ctypes
import os
import sys

SYS_PIDFD_OPEN = 434  # the same on x86_64 and arm64
SYS_PROCESS_MADVISE = 440
MADV_WILLNEED = 3


class Region(ctypes.Structure):
    _fields_ = [("base", ctypes.c_void_p), ("length", ctypes.c_size_t)]


def pids(group):
    for folder, _, files in os.walk(group):
        if "cgroup.procs" in files:
            with open(os.path.join(folder, "cgroup.procs")) as listing:
                for line in listing:
                    yield int(line)


def regions(pid):
    """What can be read of a process: not the reserved address space without access, not devices."""
    with open(f"/proc/{pid}/maps") as maps:
        for line in maps:
            parts = line.split()
            name = parts[5] if len(parts) > 5 else ""
            if "r" not in parts[1] or name.startswith("[v") or (name.startswith("/dev/") and not name.startswith("/dev/shm/")):
                continue
            start, end = (int(value, 16) for value in parts[0].split("-"))
            yield start, end - start


def main(group):
    libc = ctypes.CDLL(None, use_errno=True)
    libc.syscall.restype = ctypes.c_long
    asked = refused = processes = 0
    for pid in pids(group):
        fd = libc.syscall(SYS_PIDFD_OPEN, ctypes.c_int(pid), ctypes.c_uint(0))
        if fd < 0:
            continue
        processes += 1
        try:
            for start, length in regions(pid):
                region = Region(start, length)
                done = libc.syscall(SYS_PROCESS_MADVISE, ctypes.c_int(fd), ctypes.byref(region), ctypes.c_size_t(1), ctypes.c_int(MADV_WILLNEED), ctypes.c_uint(0))
                if done < 0:
                    refused += 1
                else:
                    asked += done
        except OSError:
            pass  # (a process that ended meanwhile)
        finally:
            os.close(fd)
    print(f"  asked for {asked // 1048576} MB of {processes} processes ({refused} parts refused)")
    return 0 if processes and asked else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
