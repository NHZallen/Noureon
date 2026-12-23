#!/bin/sh
# shellcheck disable=SC1090
# Lets the browsers go out to websites from this machine's own address instead of through the "warp" container or another upstream (Linear NOU-242).
# It changes two lines of the settings file and makes the egress proxy again. Nothing else is touched: not Docker itself, not the warp container, not the browser host service, not the firewall.
#   sh browser-host/egress-direct.sh          looks only: says what is set now and what would change
#   sh browser-host/egress-direct.sh --yes    does it, checks it, and puts everything back by itself when a check fails
#   sh browser-host/egress-direct.sh --undo   goes back to the settings of before the last --yes
# Run as root. What a browser may reach stays the same: the proxy still refuses private addresses, this machine's own addresses and every port but 80 and 443.
set -eu

ENV_FILE="${NOUREON_BROWSER_ENV:-/etc/noureon-browser/host.env}"
APP="${NOUREON_BROWSER_APP:-/opt/noureon-browser}"
BACKUP="$ENV_FILE.bak-before-direct"
fail() { echo "STOP: $1" >&2; exit 1; }

[ "$(id -u)" = "0" ] || fail "run this as root (sudo)"
[ -f "$ENV_FILE" ] || fail "$ENV_FILE is not there: this is not the browser host"
[ -f "$APP/egress-proxy.mjs" ] || fail "$APP/egress-proxy.mjs is not there: this is not the browser host"

way_out() { docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' noureon-egress 2>/dev/null | sed -n 's/^EGRESS_UPSTREAM_SOCKS=//p' | tail -1; }
no_browser_open() { [ -z "$(docker ps -q --filter name=^noureon-browser-)" ] || fail "a browser is open now. Wait until it is closed (or stop it at /admin) and run this again."; }

# The same container as step 5 of install.sh makes, from the settings as they are now.
make_proxy() {
  (
    EGRESS_UPSTREAM_SOCKS=; EGRESS_UPSTREAM_CONTAINER=; EGRESS_EXTRA_BLOCK=; PUBLIC_IP=
    . "$ENV_FILE"
    [ -n "$PUBLIC_IP" ] || { echo "PUBLIC_IP is empty in $ENV_FILE" >&2; exit 1; }
    upstream="$EGRESS_UPSTREAM_SOCKS"
    if [ -n "$EGRESS_UPSTREAM_CONTAINER" ]; then
      ip=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' "$EGRESS_UPSTREAM_CONTAINER" | awk '{print $1}')
      [ -n "$ip" ] || { echo "the container $EGRESS_UPSTREAM_CONTAINER has no address" >&2; exit 1; }
      upstream="$ip:${EGRESS_UPSTREAM_PORT:-1080}"
    fi
    docker rm -f noureon-egress >/dev/null 2>&1 || true
    docker run -d --name noureon-egress --restart unless-stopped --network host \
      --user 65534:65534 --read-only --cap-drop=ALL --security-opt no-new-privileges \
      --env-file "$ENV_FILE" -e EGRESS_BIND="$BROWSER_NET_GATEWAY" -e EGRESS_UPSTREAM_SOCKS="$upstream" \
      -e EGRESS_EXTRA_BLOCK="${PUBLIC_IP}${EGRESS_EXTRA_BLOCK:+,$EGRESS_EXTRA_BLOCK}" \
      -v "$APP/egress-proxy.mjs:/app/egress-proxy.mjs:ro" node:22-alpine node /app/egress-proxy.mjs >/dev/null || exit 1
    sleep "${WAIT_S:-3}"
    curl -fsS -m 5 "http://$BROWSER_NET_GATEWAY:$EGRESS_PORT/healthz" >/dev/null
  )
}

# Goes out as this machine, and still refuses what it must refuse.
check_direct() {
  (
    . "$ENV_FILE"
    proxy="http://$BROWSER_NET_GATEWAY:$EGRESS_PORT"
    seen=$(curl -s -m 15 -x "$proxy" https://checkip.amazonaws.com || true)
    echo "the browsers now go out as: ${seen:-nothing (no answer)}"
    [ "$seen" = "$PUBLIC_IP" ] || { echo "expected this machine's own address ($PUBLIC_IP)" >&2; exit 1; }
    for url in http://169.254.169.254/ http://10.0.0.1/ http://localhost/ "http://$PUBLIC_IP/" http://example.com:22/; do
      code=$(curl -s -m 15 -o /dev/null -w '%{http_code}' -x "$proxy" "$url" || true)
      [ "$code" = 403 ] || { echo "NOT refused: $url (got '$code')" >&2; exit 1; }
    done
    echo "still refused: the metadata service, private addresses, this machine, other ports"
  )
}

case "${1:-}" in
  '')
    now=$(way_out)
    echo "now:   the browsers go out through ${now:-this machine itself (direct)}"
    echo "--yes: EGRESS_UPSTREAM_SOCKS and EGRESS_UPSTREAM_CONTAINER become empty in $ENV_FILE and the container noureon-egress is made again"
    ;;
  --yes)
    no_browser_open
    [ -n "$(way_out)" ] || { echo "the browsers go out directly already"; check_direct; exit 0; }
    cp -p "$ENV_FILE" "$BACKUP"
    echo "settings of before kept in $BACKUP"
    sed -i -e 's/^EGRESS_UPSTREAM_SOCKS=.*/EGRESS_UPSTREAM_SOCKS=/' -e 's/^EGRESS_UPSTREAM_CONTAINER=.*/EGRESS_UPSTREAM_CONTAINER=/' "$ENV_FILE"
    if make_proxy && check_direct; then echo "DONE. To go back: sh $0 --undo"
    else
      echo "a check failed: putting the settings of before back" >&2
      cp -p "$BACKUP" "$ENV_FILE"
      make_proxy || fail "the egress proxy did not come back; look at: docker logs noureon-egress"
      fail "nothing was changed in the end"
    fi
    ;;
  --undo)
    no_browser_open
    [ -f "$BACKUP" ] || fail "$BACKUP is not there: nothing to go back to"
    cp -p "$BACKUP" "$ENV_FILE"
    make_proxy || fail "the egress proxy does not answer; look at: docker logs noureon-egress"
    echo "back to the way out of before: $(way_out)"
    ;;
  *) echo "usage: $0 [--yes | --undo]" >&2; exit 2 ;;
esac
