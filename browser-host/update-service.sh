#!/bin/sh
# shellcheck disable=SC1090
# Puts the program of the browser host (the .mjs files of this folder) on the machine that runs it, with the way Chromium is started (chromium.conf.template, with the proxy address the machine has
# already) and what it may do (policies.json), and restarts it. Nothing else is touched: not Docker, the network, the firewall, the egress proxy or the settings file.
#   sh browser-host/update-service.sh          looks only: says which files would change, and how long a browser takes to open and close now
#   sh browser-host/update-service.sh --yes    does it, opens and closes one browser with it, and puts the files of before back by itself when that fails
#   sh browser-host/update-service.sh --undo   goes back to the files of before the last --yes
# Run as root, from a fresh copy of the repository. Browsers that are open would be closed by the restart, so it stops when there are any.
set -eu

HERE=$(cd "$(dirname "$0")" && pwd)
ENV_FILE="${NOUREON_BROWSER_ENV:-/etc/noureon-browser/host.env}"
APP="${NOUREON_BROWSER_APP:-/opt/noureon-browser}"
SERVICE="$APP/service"
BACKUP="$APP/service.bak-before-update"
CONF="$APP/chromium.conf"
POLICIES="$APP/policies.json"
UNIT=noureon-browser-host.service
PAGE="${NOUREON_BROWSER_CHECK_URL:-https://example.com/}"
FILES="auth.mjs cdp-actions.mjs page-look.mjs cdp-service.mjs call.mjs check-origin.mjs config.mjs docker-adapter.mjs docker-args.mjs main.mjs server.mjs session-manager.mjs egress-proxy.mjs live.mjs live-proxy.mjs neko-api.mjs"
fail() { echo "STOP: $1" >&2; exit 1; }

[ "$(id -u)" = "0" ] || fail "run this as root (sudo)"
[ -f "$ENV_FILE" ] || fail "$ENV_FILE is not there: this is not the browser host"
[ -f "$SERVICE/main.mjs" ] || fail "$SERVICE/main.mjs is not there: this is not the browser host"
for f in $FILES; do [ -f "$HERE/$f" ] || fail "$HERE/$f is missing: run this from a whole copy of the repository"; done

for f in chromium.conf.template policies.json; do [ -f "$HERE/$f" ] || fail "$HERE/$f is missing: run this from a whole copy of the repository"; done
[ -f "$POLICIES" ] || fail "$POLICIES is not there: this is not the browser host"
PROXY=$(sed -n 's/^ *--proxy-server=\([^ ]*\) *$/\1/p' "$CONF" 2>/dev/null | head -n 1)
[ -n "$PROXY" ] || fail "$CONF is not there, or names no proxy: this is not the browser host"
new_conf() { sed "s#@@PROXY@@#$PROXY#" "$HERE/chromium.conf.template"; }

# (A browser that is frozen, put aside for later, is not open: the restart removes it, and its person gets a new one with the same pages.)
no_browser_open() {
  health=$(host GET /v1/health 2>/dev/null || true)
  case "$health" in
    *'"sessions":0,"queued":0'*) return 0 ;;
    *'"sessions":'*) fail "a browser is open now. Wait until it is closed (or stop it at /admin) and run this again." ;;
  esac
  [ -z "$(docker ps -q --filter name=^noureon-browser- --filter status=running)" ] || fail "a browser is open now. Wait until it is closed (or stop it at /admin) and run this again."
}
# The root helper of frozen browsers, when setup-parking.sh installed it, is renewed with the rest.
helper() { [ ! -f "$APP/memory-helper.py" ] || cmp -s "$HERE/memory-helper.py" "$APP/memory-helper.py" || { install -m 0755 "$HERE/memory-helper.py" "$APP/memory-helper.py" && systemctl restart noureon-browser-memory.service; }; }
# (The secret stays in the environment of the small program that signs the request; nothing prints it.)
host() { ( set -a; . "$ENV_FILE"; set +a; BROWSER_HOST_BIND="$BROWSER_NET_GATEWAY" node "$SERVICE/call.mjs" "$@" ); }
ms() { node -p 'Date.now()'; }

restart() {
  systemctl restart "$UNIT"
  i=0
  until host GET /v1/health >/dev/null 2>&1; do
    i=$((i + 1)); [ "$i" -lt 20 ] || { echo "the browser host does not answer after the restart" >&2; return 1; }
    sleep 1
  done
}

# Opens one empty browser, looks at a page with it, closes it, and says how long each took.
try_one() {
  id="update-check-$(ms)"
  start=$(ms)
  host POST /v1/sessions --json "{\"sessionId\":\"$id\",\"userId\":\"update-check\"}" >/dev/null || { echo "the host did not take the order" >&2; return 1; }
  while :; do
    state=$(host GET "/v1/sessions/$id" 2>/dev/null | sed -n 's/.*"state":"\([a-z_]*\)".*/\1/p')
    case "$state" in
      ready) break ;;
      failed | stopped) echo "the browser did not start ($state)" >&2; return 1 ;;
    esac
    [ $(($(ms) - start)) -lt 90000 ] || { echo "the browser was not ready after 90 seconds (${state:-no answer})" >&2; host DELETE "/v1/sessions/$id" >/dev/null 2>&1; return 1; }
    sleep 0.2
  done
  opened=$(ms)
  works=0
  host POST "/v1/sessions/$id/actions" --json "{\"type\":\"navigate\",\"url\":\"$PAGE\"}" >/dev/null && works=1
  # (The look at the page has a file of its own: it is asked for once, so that a missing or broken one is seen here.)
  if [ -f "$SERVICE/page-look.mjs" ]; then host POST "/v1/sessions/$id/actions" --json '{"type":"snapshot","inOrder":true}' 2>/dev/null | grep -q '"content":' || { works=0; echo "it could not look at the page" >&2; }; fi
  acted=$(ms)
  host DELETE "/v1/sessions/$id?save=1" --out /dev/null >/dev/null || works=0
  closed=$(ms)
  echo "one browser: ready after $((opened - start)) ms, first page after $((acted - opened)) ms more, closed in $((closed - acted)) ms"
  [ "$works" = 1 ] || { echo "it started, but it could not open a page or be closed" >&2; return 1; }
}

put_back() { rm -rf "$SERVICE.new"; cp -Rp "$BACKUP" "$SERVICE.new"; rm -rf "$SERVICE"; mv "$SERVICE.new" "$SERVICE"; [ ! -f "$BACKUP.conf" ] || { install -m 0644 "$BACKUP.conf" "$CONF"; install -m 0644 "$BACKUP.policies" "$POLICIES"; }; restart; }

case "${1:-}" in
  '')
    changed=
    for f in $FILES; do cmp -s "$HERE/$f" "$SERVICE/$f" || changed="$changed $f"; done
    new_conf | cmp -s - "$CONF" || changed="$changed chromium.conf"
    cmp -s "$HERE/policies.json" "$POLICIES" || changed="$changed policies.json"
    echo "files that would change:${changed:- none}"
    no_browser_open
    try_one || fail "the browser host has a problem already"
    [ -z "$changed" ] || echo "to do it: sh $0 --yes"
    ;;
  --yes)
    no_browser_open
    rm -rf "$BACKUP"; cp -Rp "$SERVICE" "$BACKUP"; cp -p "$POLICIES" "$BACKUP.policies"; cp -p "$CONF" "$BACKUP.conf"
    echo "files of before kept in $BACKUP"
    for f in $FILES; do install -m 0644 "$HERE/$f" "$SERVICE/$f"; done
    new_conf > "$CONF.new"; chmod 0644 "$CONF.new"; mv "$CONF.new" "$CONF"
    install -m 0644 "$HERE/policies.json" "$POLICIES"
    if restart && try_one; then helper || echo "the memory helper could not be renewed (journalctl -u noureon-browser-memory)" >&2; echo "DONE. To go back: sh $0 --undo"
    else
      echo "a check failed: putting the files of before back" >&2
      put_back || fail "the browser host did not come back; look at: journalctl -u $UNIT -n 30"
      fail "nothing was changed in the end"
    fi
    ;;
  --undo)
    [ -f "$BACKUP/main.mjs" ] || fail "$BACKUP is not there: nothing to go back to"
    no_browser_open
    put_back || fail "the browser host does not answer; look at: journalctl -u $UNIT -n 30"
    try_one || fail "the files of before are back, but a browser did not start"
    echo "back to the files of before"
    ;;
  *) echo "usage: $0 [--yes | --undo]" >&2; exit 2 ;;
esac
