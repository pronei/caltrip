#!/bin/sh
# Sets the four R2_* Fly secrets the live service needs to keep each train's history in R2
# (README, "history"). Run it yourself in a terminal: it asks for the values, hands them to
# `fly secrets import` on stdin, and never prints them or writes them anywhere else.
#
# Before running: in the Cloudflare dashboard, R2 → Manage API tokens → Create token,
# permission "Object Read & Write", applied to the one bucket named below. The page then shows
# the access key id, the secret (once) and the account id (the hex at the start of the S3 endpoint).
#
# Setting secrets restarts the machine: the days held in memory until now are lost, as they
# would be on any deploy. From then on /healthz reports "history": {"kept": true}.
set -eu
app="${FLY_APP:-caltrip-live}"
bucket="${R2_HISTORY_BUCKET:-caltrip-history}"

command -v fly >/dev/null 2>&1 || { echo "fly is not on the PATH" >&2; exit 1; }
[ -t 0 ] || { echo "Run this in a terminal: it asks for the secret values." >&2; exit 1; }

hidden() { # hidden <prompt>: reads one line without echo into $reply
  printf '%s' "$1"
  trap 'stty echo; printf "\n"; exit 130' INT TERM
  stty -echo; IFS= read -r reply; stty echo
  trap - INT TERM
  printf '\n'
}

printf 'Cloudflare account id: '; IFS= read -r account
hidden 'R2 token access key id (not shown): '; key=$reply
hidden 'R2 token secret access key (not shown): '; secret=$reply
if [ -z "$account" ] || [ -z "$key" ] || [ -z "$secret" ]; then
  echo "A value is empty; nothing was set." >&2; exit 1
fi

printf 'R2_ACCOUNT_ID=%s\nR2_HISTORY_BUCKET=%s\nR2_HISTORY_ACCESS_KEY_ID=%s\nR2_HISTORY_SECRET_ACCESS_KEY=%s\n' \
  "$account" "$bucket" "$key" "$secret" | fly secrets import -a "$app"
unset account key secret reply

echo "Set on $app. Check: curl -s https://$app.fly.dev/healthz, where history.kept should be true."
