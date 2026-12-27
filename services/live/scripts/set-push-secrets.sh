#!/bin/sh
# Makes the VAPID key pair the live service signs reminders with, and sets it as two Fly secrets
# (README, "Reminders"). Run it yourself, once: cmd/vapidgen makes the pair and it goes straight into
# `fly secrets import` on stdin. No value is printed or written anywhere else, so Fly has the only copy.
#
# The pair is permanent. Every rider's push subscription is tied to the public key: a new pair ends
# them all, and their pending reminders with them. So this stops when a pair is already set, unless you
# type the word it asks for.
#
# Setting secrets restarts the machine: open streams reconnect, and what is held only in memory is lost,
# as on any deploy. From then on /healthz reports "push": {"on": true}.
set -eu
app="${FLY_APP:-caltrip-live}"
cd "$(dirname "$0")/.."

command -v fly >/dev/null 2>&1 || { echo "fly is not on the PATH" >&2; exit 1; }
command -v go >/dev/null 2>&1 || { echo "go is not on the PATH" >&2; exit 1; }

# Names and digests only: fly never shows a value.
set_now=$(fly secrets list -a "$app") || { echo "Couldn't list $app's secrets; nothing was set." >&2; exit 1; }
case "$set_now" in
*VAPID_*)
  echo "$app already has a VAPID pair. A new one ends every rider's subscription and pending reminders." >&2
  [ -t 0 ] || { echo "Nothing was set." >&2; exit 1; }
  printf 'Type "replace" to go on: '; IFS= read -r answer
  [ "$answer" = "replace" ] || { echo "Nothing was set." >&2; exit 1; }
  ;;
esac

# Built first, so that a build that fails never reaches fly.
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
go build -o "$tmp/vapidgen" ./cmd/vapidgen

echo "Setting the pair on $app. This restarts the machine."
"$tmp/vapidgen" | fly secrets import -a "$app"

echo "Set on $app. Check: curl -s https://$app.fly.dev/healthz, where push.on should be true."
