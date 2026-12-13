#!/usr/bin/env bash
set -euo pipefail

BACKEND_URL="${BACKEND_URL:-http://localhost:8787}"
EMAIL="${MDM_ADMIN_EMAIL:-admin@demo.local}"
PASSWORD="${MDM_ADMIN_PASSWORD:-admin123}"
ADB="${ADB:-adb}"

say() { printf '\n==> %s\n' "$*"; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
json_token() { python3 -c 'import json,sys; print(json.load(sys.stdin)["token"])'; }

say "Checking backend at $BACKEND_URL"
TOKEN="$(curl -fsS -X POST "$BACKEND_URL/api/auth/login" \
  -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}" | json_token)" \
  || die "login failed; is the backend running?"
AUTH=(-H "authorization: Bearer $TOKEN" -H 'content-type: application/json')

DEVICES="$(curl -fsS "${AUTH[@]}" "$BACKEND_URL/api/devices")"
DEVICE_ID="$(printf '%s' "$DEVICES" | python3 -c 'import json,sys
devices = json.load(sys.stdin)["devices"]
if not devices:
    sys.exit("no enrolled device")
print(devices[0]["id"])')" || die "no enrolled device"

say "Foregrounding the DPC, then moving it to the background"
"$ADB" shell input keyevent KEYCODE_WAKEUP >/dev/null 2>&1 || true
"$ADB" shell wm dismiss-keyguard >/dev/null 2>&1 || true
"$ADB" shell am start -n com.example.mdmpoc/.MainActivity >/dev/null 2>&1 || true
sleep 2
"$ADB" shell input keyevent KEYCODE_HOME
sleep 2
"$ADB" logcat -c

say "Queueing SYNC_POLICY with the app in the background"
COMMAND_ID="$(curl -fsS -X POST "${AUTH[@]}" "$BACKEND_URL/api/devices/$DEVICE_ID/commands" \
  -d '{"type":"SYNC_POLICY"}' | python3 -c 'import json,sys; print(json.load(sys.stdin)["command"]["id"])')"

STATUS=""
for _ in $(seq 1 20); do
  STATUS="$(curl -fsS "${AUTH[@]}" "$BACKEND_URL/api/devices/$DEVICE_ID" | python3 -c 'import json,sys
target = sys.argv[1]
commands = json.load(sys.stdin)["commands"]
match = next((c for c in commands if c["id"] == target), None)
print(match["status"] if match else "MISSING")' "$COMMAND_ID")"
  [ "$STATUS" = "ACKED" ] && break
  sleep 1
done
[ "$STATUS" = "ACKED" ] || die "command $COMMAND_ID was not acknowledged by push (status=$STATUS)"
say "Command acknowledged without a manual sync"

LOG="$("$ADB" logcat -d | grep -E 'MdmPush.*message|MdmSync.*SYNC_POLICY' | tail -5 || true)"
printf '%s\n' "$LOG"
printf '%s' "$LOG" | grep -q 'MdmPush' || die "WebSocket message was not observed in logcat"
printf '%s' "$LOG" | grep -q 'SYNC_POLICY' || die "push-triggered sync was not observed in logcat"

say "PASS: command delivered over the WebSocket to a backgrounded DPC and acknowledged"
