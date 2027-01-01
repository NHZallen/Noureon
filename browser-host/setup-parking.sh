#!/bin/sh
# Sets the browser host up to keep browsers frozen with their memory on disk (design doc §20). Run once, as root, from a fresh copy of the repository:
#   sh browser-host/setup-parking.sh          looks only: says what is there and what would be done
#   sh browser-host/setup-parking.sh --yes    does it
#   sh browser-host/setup-parking.sh --undo   goes back to the swap of before
# What it changes, on a machine that may run other services too:
#   - the swap of the WHOLE machine becomes an 8 GB encrypted file (a new random key at every start, so nothing of it can be read later); the unencrypted swap of before is switched off
#   - the browsers may use swap (noureon-browser.slice; they could not before)
#   - a small root service (memory-helper.py) moves a frozen browser's memory to disk and back, on the request of the browser host only
# The swap is opened by a service of its own, not by /etc/crypttab or /etc/fstab: if it ever failed, the machine would still start, only without swap.
set -eu

HERE=$(cd "$(dirname "$0")" && pwd)
ROOT="${NOUREON_SETUP_ROOT:-}"  # (for the dry run of the tests: everything is written under it)
APP="${NOUREON_BROWSER_APP:-/opt/noureon-browser}"
SWAPFILE="${NOUREON_SWAPFILE:-/swap-noureon}"
SIZE_GB="${NOUREON_SWAP_GB:-8}"
UNITS="$ROOT/etc/systemd/system"
DROPIN="$UNITS/noureon-browser.slice.d/park.conf"
SWAPS="${NOUREON_SWAPS_FILE:-/proc/swaps}"
FSTAB="$ROOT/etc/fstab"
BEFORE="$ROOT/etc/noureon-browser/swap-before"
fail() { echo "STOP: $1" >&2; exit 1; }
say() { echo "== $1"; }
others() { awk 'NR > 1 { print $1 }' "$SWAPS" | grep -v -e '^/dev/dm-' -e '^/dev/mapper/' || true; }
encrypted() { awk 'NR > 1 { print $1 }' "$SWAPS" | grep -q -e '^/dev/dm-' -e '^/dev/mapper/'; }

[ "$(id -u)" = "0" ] || fail "run this as root (sudo)"
[ -f "$ROOT/etc/noureon-browser/host.env" ] || fail "this is not the browser host"
for f in memory-helper.py; do [ -f "$HERE/$f" ] || fail "$HERE/$f is missing: run this from a whole copy of the repository"; done
command -v python3 >/dev/null 2>&1 || fail "python3 is not here"
command -v docker >/dev/null 2>&1 || fail "docker is not here"

if [ "${1:-}" = "--undo" ]; then
  say "putting the swap of before back"
  systemctl disable --now noureon-browser-memory.service >/dev/null 2>&1 || true
  rm -f "$UNITS/noureon-browser-memory.service" "$APP/memory-helper.py" "$DROPIN"
  [ ! -f "$BEFORE.fstab" ] || cp -p "$BEFORE.fstab" "$FSTAB"
  if [ -f "$BEFORE" ]; then while read -r device; do swapon "$device" || echo "could not switch $device on again" >&2; done <"$BEFORE"; fi
  systemctl disable --now noureon-swap.service >/dev/null 2>&1 || echo "the encrypted swap could not be switched off now (it goes at the next start)" >&2
  rm -f "$UNITS/noureon-swap.service" "$ROOT/usr/local/sbin/noureon-swap" "$SWAPFILE"
  systemctl daemon-reload
  echo "DONE"
  exit 0
fi

say "what is here"
echo "  swap now:"; sed 's/^/    /' "$SWAPS"
free_gb=$(df -BG --output=avail "$(dirname "$SWAPFILE")" | tail -n 1 | tr -dc '0-9')
echo "  free disk: ${free_gb} GB (needed: $((SIZE_GB + 4)) GB)"
if encrypted; then echo "  the encrypted swap is already on"; else [ "$free_gb" -ge $((SIZE_GB + 4)) ] || fail "not enough free disk"; fi

if [ "${1:-}" != "--yes" ]; then
  say "what would be done (nothing is changed without --yes)"
  echo "  make $SWAPFILE (${SIZE_GB} GB), encrypted swap on it, at every start (noureon-swap.service)"
  [ -z "$(others)" ] || echo "  switch off: $(others | tr '\n' ' ')"
  echo "  let the browsers use swap (up to 6 GB), install and start noureon-browser-memory.service"
  exit 0
fi

command -v cryptsetup >/dev/null 2>&1 || { say "installing cryptsetup"; apt-get install -y cryptsetup-bin >/dev/null || fail "cryptsetup could not be installed"; }
mkdir -p "$ROOT/etc/noureon-browser" "$ROOT/usr/local/sbin" "$UNITS/noureon-browser.slice.d" "$APP"

say "the encrypted swap"
cat >"$ROOT/usr/local/sbin/noureon-swap" <<EOF
#!/bin/sh
# Opens the encrypted swap of Noureon's browser host (a new random key every time) or closes it. Made by setup-parking.sh.
set -eu
case "\${1:-}" in
  start)
    [ -e /dev/mapper/noureon-swap ] || cryptsetup open --type plain --cipher aes-xts-plain64 --key-size 256 --key-file /dev/urandom $SWAPFILE noureon-swap
    mkswap /dev/mapper/noureon-swap >/dev/null
    swapon -p 10 /dev/mapper/noureon-swap
    ;;
  stop)
    swapoff /dev/mapper/noureon-swap
    cryptsetup close noureon-swap
    ;;
  *) echo "start or stop" >&2; exit 2 ;;
esac
EOF
chmod 0755 "$ROOT/usr/local/sbin/noureon-swap"
cat >"$UNITS/noureon-swap.service" <<EOF
[Unit]
Description=Encrypted swap of the Noureon browser host
After=local-fs.target

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/local/sbin/noureon-swap start
ExecStop=/usr/local/sbin/noureon-swap stop

[Install]
WantedBy=multi-user.target
EOF
if ! encrypted; then
  [ -f "$SWAPFILE" ] || fallocate -l "${SIZE_GB}G" "$SWAPFILE" || fail "$SWAPFILE could not be made"
  chmod 600 "$SWAPFILE"
fi
systemctl daemon-reload
systemctl enable --now noureon-swap.service || fail "the encrypted swap could not be switched on; nothing else was changed"
encrypted || fail "the encrypted swap does not show in $SWAPS; nothing else was changed"

say "switching off the swap that is not encrypted"
if [ -n "$(others)" ]; then
  others >"$BEFORE"
  [ -f "$BEFORE.fstab" ] || cp -p "$FSTAB" "$BEFORE.fstab"
  for device in $(others); do
    swapoff "$device" || fail "$device could not be switched off (not enough free memory?); the encrypted swap stays on beside it"
    sed -i "s|^\($device[[:space:]].*\)\$|# (off since setup-parking.sh) \1|" "$FSTAB"
  done
fi
[ -z "$(others)" ] || fail "unencrypted swap is still on: $(others | tr '\n' ' ')"

say "the browsers may use swap"
printf '# Made by setup-parking.sh: frozen browsers go to the encrypted swap.\n[Slice]\nMemorySwapMax=6G\n' >"$DROPIN"
systemctl daemon-reload

say "the helper that moves a browser's memory"
install -m 0755 "$HERE/memory-helper.py" "$APP/memory-helper.py"
cat >"$UNITS/noureon-browser-memory.service" <<EOF
[Unit]
Description=Noureon browser host: moves a frozen browser's memory to disk and back (root, asked over a socket)
After=docker.service noureon-swap.service

[Service]
Type=simple
User=root
Group=noureon-browser
RuntimeDirectory=noureon-browser-memory
RuntimeDirectoryMode=0750
ExecStart=/usr/bin/python3 -I $APP/memory-helper.py
Restart=on-failure
RestartSec=5
NoNewPrivileges=yes
ProtectHome=yes
PrivateTmp=yes
ProtectKernelModules=yes
RestrictAddressFamilies=AF_UNIX

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable noureon-browser-memory.service >/dev/null
systemctl restart noureon-browser-memory.service || fail "the helper did not start (journalctl -u noureon-browser-memory)"
sleep 1
systemctl is-active --quiet noureon-browser-memory.service || fail "the helper did not stay up (journalctl -u noureon-browser-memory)"
echo "  swap now:"; sed 's/^/    /' "$SWAPS"
echo "DONE"
