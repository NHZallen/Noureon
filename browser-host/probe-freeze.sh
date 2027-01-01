#!/bin/sh
# shellcheck disable=SC1090,SC2015
# A measurement, not a feature: how much memory does a frozen browser give back when its memory is moved to disk, and how long does it take to go on again?
#   sh browser-host/probe-freeze.sh      (as root, on the browser host, while no browser is open)
# It opens one empty browser of its own (no login state, nothing of anybody in it), opens a few public pages, freezes it (docker pause), asks the kernel to move its memory to the disk, thaws it,
# and times what it can do then. For the run it lets this browser use swap (normally forbidden), and puts that back when it ends, also when it fails. Nothing is installed or changed for good.
set -eu

ENV_FILE="${NOUREON_BROWSER_ENV:-/etc/noureon-browser/host.env}"
APP="${NOUREON_BROWSER_APP:-/opt/noureon-browser}"
SERVICE="$APP/service"
HERE=$(cd "$(dirname "$0")" && pwd)
CGROOT="${NOUREON_CGROUP_ROOT:-/sys/fs/cgroup}"
PROC="${NOUREON_PROC_ROOT:-/proc}"
FROZEN_SECONDS="${NOUREON_FROZEN_SECONDS:-45}"
SETTLE_SECONDS="${NOUREON_SETTLE_SECONDS:-30}"
PAGES="${NOUREON_PROBE_PAGES:-https://en.wikipedia.org/wiki/Taiwan https://news.ycombinator.com/ https://developer.mozilla.org/ https://www.bbc.com/news}"
fail() { echo "STOP: $1" >&2; exit 1; }

[ "$(id -u)" = "0" ] || fail "run this as root (sudo)"
[ -f "$ENV_FILE" ] || fail "$ENV_FILE is not there: this is not the browser host"
[ -f "$SERVICE/call.mjs" ] || fail "$SERVICE/call.mjs is not there: this is not the browser host"
[ -z "$(docker ps -q --filter name=^noureon-browser-)" ] || fail "a browser is open now. Wait until it is closed and run this again."

# (The secret stays in the environment of the small program that signs the request; nothing prints it.)
host() { ( set -a; . "$ENV_FILE"; set +a; BROWSER_HOST_BIND="$BROWSER_NET_GATEWAY" node "$SERVICE/call.mjs" "$@" ); }
ms() { node -p 'Date.now()'; }
mb() { if [ -r "$1" ]; then echo $(($(cat "$1") / 1048576)); else echo "?"; fi; }
action() { host POST "/v1/sessions/$id/actions" --json "$1" --out /dev/null >/dev/null 2>&1; }
timed() { # name, action: how long the action takes
  from=$(ms)
  if action "$2"; then echo "  $1: $(($(ms) - from)) ms"; else echo "  $1: FAILED after $(($(ms) - from)) ms"; fi
}

id="freeze-check-$(ms)"
name="noureon-browser-$id"
slice=""
slice_before=""
clean_up() {
  docker unpause "$name" >/dev/null 2>&1 || true
  host DELETE "/v1/sessions/$id" >/dev/null 2>&1 || true
  [ -z "$slice_before" ] || echo "$slice_before" >"$slice/memory.swap.max" || echo "could not put back $slice/memory.swap.max (it was $slice_before)" >&2
}
trap clean_up EXIT
trap 'exit 1' INT TERM

echo "== a test browser"
host POST /v1/sessions --json "{\"sessionId\":\"$id\",\"userId\":\"freeze-check\"}" >/dev/null || fail "the host did not take the order"
start=$(ms)
while :; do
  state=$(host GET "/v1/sessions/$id" 2>/dev/null | sed -n 's/.*"state":"\([a-z_]*\)".*/\1/p')
  case "$state" in
    ready) break ;;
    failed | stopped) fail "the browser did not start ($state)" ;;
  esac
  [ $(($(ms) - start)) -lt 90000 ] || fail "the browser was not ready after 90 seconds"
  sleep 0.5
done
echo "  started in $(($(ms) - start)) ms"

pid=$(docker inspect -f '{{.State.Pid}}' "$name")
group="$CGROOT$(sed -n 's/^0:://p' "$PROC/$pid/cgroup")"
[ -w "$group/memory.reclaim" ] || fail "$group/memory.reclaim is not there: this kernel cannot move memory to disk on request"
slice=$(dirname "$group")

opened=0
for page in $PAGES; do
  if [ "$opened" = 0 ]; then action "{\"type\":\"navigate\",\"url\":\"$page\"}" || echo "  did not open: $page"; else action "{\"type\":\"tabs\",\"op\":\"new\",\"url\":\"$page\"}" || echo "  did not open: $page"; fi
  opened=$((opened + 1))
done
sleep "$SETTLE_SECONDS"

echo "== before freezing ($opened pages open)"
echo "  memory in RAM: $(mb "$group/memory.current") MB"
timed "a picture of the screen" '{"type":"screenshot"}'
timed "a look at the page" '{"type":"snapshot","inOrder":true}'

slice_before=$(cat "$slice/memory.swap.max")
echo max >"$slice/memory.swap.max"
echo max >"$group/memory.swap.max"

# Freezes the browser, moves it to disk, thaws it after a while and times what it can do; with "ahead" its memory is asked back all at once before it is thawed.
round() { # how
  echo "== frozen ($1)"
  from=$(ms)
  docker pause "$name" >/dev/null || fail "it could not be frozen"
  for _ in 1 2 3; do cat "$group/memory.current" >"$group/memory.reclaim" 2>/dev/null || true; done
  echo "  freezing and moving to disk took $(($(ms) - from)) ms"
  echo "  memory in RAM: $(mb "$group/memory.current") MB, on disk: $(mb "$group/memory.swap.current") MB"
  sleep "$FROZEN_SECONDS"

  echo "== thawed after $FROZEN_SECONDS seconds ($1)"
  all=$(ms)
  if [ "$1" = ahead ]; then
    python3 -I "$HERE/probe-readahead.py" "$group" || echo "  nothing could be asked back"
    echo "  asking it back took $(($(ms) - all)) ms"
  fi
  from=$(ms)
  docker unpause "$name" >/dev/null || fail "it could not be thawed"
  echo "  unfreezing took $(($(ms) - from)) ms"
  timed "first picture of the screen" '{"type":"screenshot"}'
  echo "  from asking for it to the first picture: $(($(ms) - all)) ms"
  timed "first look at the page" '{"type":"snapshot","inOrder":true}'
  timed "second picture" '{"type":"screenshot"}'
  echo "  memory in RAM: $(mb "$group/memory.current") MB, on disk: $(mb "$group/memory.swap.current") MB"
}

round plain
if command -v python3 >/dev/null 2>&1; then round ahead; else echo "python3 is not here: the read-back was not tried"; fi
timed "a new page" '{"type":"navigate","url":"https://example.com/"}'
echo "DONE"
