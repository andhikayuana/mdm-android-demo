#!/usr/bin/env bash
set -euo pipefail

BACKEND_URL="${BACKEND_URL:-http://localhost:8787}"
ANDROID_SERVER_URL="${ANDROID_SERVER_URL:-http://10.0.2.2:8787}"
GROUP_NAME="${GROUP_NAME:-Default Group}"
EMAIL="${MDM_ADMIN_EMAIL:-admin@demo.local}"
PASSWORD="${MDM_ADMIN_PASSWORD:-admin123}"
ADB="${ADB:-adb}"
MAESTRO="${MAESTRO:-maestro}"
KIOSK_PACKAGE="${KIOSK_PACKAGE:-com.example.kioskdemo}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DPC_APK="$ROOT/android-dpc/app/build/outputs/apk/debug/app-debug.apk"
KIOSK_APK="$ROOT/android-dpc/kiosk-demo/build/outputs/apk/debug/kiosk-demo-debug.apk"

say() { printf '\n==> %s\n' "$*"; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

json_token() { python3 -c 'import json,sys; print(json.load(sys.stdin)["token"])'; }
json_group() {
  python3 -c 'import json,sys
groups = json.load(sys.stdin)["groups"]
match = next((g for g in groups if g["name"] == sys.argv[1]), None)
if not match:
    sys.exit("group not found: " + sys.argv[1])
print(json.dumps(match))' "$GROUP_NAME"
}
json_field() { python3 -c 'import json,sys; data=json.load(sys.stdin); print(data[sys.argv[1]])' "$1"; }

say "Checking backend at $BACKEND_URL"
TOKEN="$(curl -fsS -X POST "$BACKEND_URL/api/auth/login" \
  -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}" | json_token)" \
  || die "login failed; is the backend running?"
AUTH=(-H "authorization: Bearer $TOKEN" -H 'content-type: application/json')
GROUP_ID="$(curl -fsS "${AUTH[@]}" "$BACKEND_URL/api/groups" | json_group | json_field id)"

set_policy() {
  local camera="$1" kiosk="$2"
  local kiosk_json="null"
  if [ -n "$kiosk" ]; then kiosk_json="\"$kiosk\""; fi
  curl -fsS -X PUT "${AUTH[@]}" "$BACKEND_URL/api/groups/$GROUP_ID/policy" \
    -d "{\"policy\":{\"camera_disabled\":$camera,\"disallow_unknown_sources\":true,\"disallow_factory_reset\":false,\"kiosk_package\":$kiosk_json,\"min_security_patch\":\"2026-01-01\"}}" \
    | json_field group >/dev/null
  curl -fsS "${AUTH[@]}" "$BACKEND_URL/api/groups" | json_group | json_field policy_version
}

is_device_owner() {
  "$ADB" shell dumpsys device_policy 2>/dev/null | awk '
    /Device Owner:/ { in_owner = 1 }
    in_owner && /package=com.example.mdmpoc/ { found = 1 }
    in_owner && /^[[:space:]]*$/ { in_owner = 0 }
    END { exit(found ? 0 : 1) }'
}

resumed() {
  "$ADB" shell dumpsys activity activities 2>/dev/null | grep -m1 -E 'topResumedActivity|mResumedActivity' || true
}

wait_for_boot() {
  "$ADB" wait-for-device
  for _ in $(seq 1 90); do
    [ "$("$ADB" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ] && return 0
    sleep 2
  done
  die "device did not finish booting"
}

lock_task_state() {
  "$ADB" shell dumpsys activity activities 2>/dev/null | grep -im1 'lockTaskModeState' || true
}

say "Building and installing the DPC and kiosk app"
(cd "$ROOT/android-dpc" && ./gradlew assembleDebug -q)
"$ADB" install -r "$DPC_APK" >/dev/null
"$ADB" install -r "$KIOSK_APK" >/dev/null
"$ADB" shell pm clear com.example.mdmpoc >/dev/null 2>&1 || true
"$ADB" shell settings put secure stylus_handwriting_enabled 0 >/dev/null 2>&1 || true

if ! is_device_owner; then
  say "Setting Device Owner"
  for attempt in 1 2 3 4 5; do
    if "$ADB" shell dpm set-device-owner com.example.mdmpoc/.admin.MyDeviceAdminReceiver; then
      break
    fi
    sleep 5
  done
  is_device_owner || die "could not set Device Owner (factory reset the emulator, remove accounts, then retry)"
fi

say "Creating enrollment token with kiosk disabled"
TOKEN_JSON="$(curl -fsS -X POST "${AUTH[@]}" "$BACKEND_URL/api/enrollment-tokens" \
  -d "{\"group_id\":\"$GROUP_ID\"}")"
ENROLL_TOKEN="$(printf '%s' "$TOKEN_JSON" | json_token)"
set_policy false "" >/dev/null

say "Resetting any existing enrollment and enrolling"
"$ADB" shell am broadcast -a com.example.mdmpoc.action.SYNC_NOW -n com.example.mdmpoc/.sync.SyncTriggerReceiver >/dev/null 2>&1 || true
sleep 2
"$ADB" shell am force-stop "$KIOSK_PACKAGE" >/dev/null 2>&1 || true
"$ADB" shell cmd package set-home-activity com.google.android.apps.nexuslauncher/.NexusLauncherActivity >/dev/null 2>&1 || true
"$ADB" shell input keyevent KEYCODE_WAKEUP >/dev/null 2>&1 || true
"$ADB" shell wm dismiss-keyguard >/dev/null 2>&1 || true
"$MAESTRO" test "$ROOT/android-dpc/maestro/reset-enrollment.yaml"
"$MAESTRO" test -e SERVER_URL="$ANDROID_SERVER_URL" -e ENROLL_TOKEN="$ENROLL_TOKEN" \
  "$ROOT/android-dpc/maestro/enrollment-and-sync.yaml"

say "Enabling kiosk policy and syncing"
VERSION="$(set_policy false "$KIOSK_PACKAGE")"
"$MAESTRO" test "$ROOT/android-dpc/maestro/sync-only.yaml"
say "Policy v$VERSION now targets $KIOSK_PACKAGE"

say "Opening the kiosk app through the HOME intent"
"$ADB" shell input keyevent KEYCODE_HOME
sleep 3
RESUMED="$(resumed)"
printf '%s\n' "$RESUMED"
printf '%s' "$RESUMED" | grep -q "$KIOSK_PACKAGE" || die "kiosk app is not resumed after HOME"
LOCK_STATE="$(lock_task_state)"
printf '%s\n' "$LOCK_STATE"
printf '%s' "$LOCK_STATE" | grep -qi 'LOCK_TASK\|LOCKED' || die "kiosk app did not enter lock task mode"

say "Checking BACK is blocked while locked"
"$ADB" shell input keyevent KEYCODE_BACK
sleep 1
resumed | grep -q "$KIOSK_PACKAGE" || die "BACK escaped the kiosk app"

say "Checking Device Owner status bar/keyguard state"
STATE="$("$ADB" shell dumpsys device_policy 2>/dev/null | grep -iE 'status.bar|keyguard' | head -6 || true)"
printf '%s\n' "$STATE"
if [ -z "$STATE" ]; then
  say "WARN: dumpsys did not expose status bar/keyguard flags on this API"
fi

say "Clearing kiosk policy"
VERSION="$(set_policy false "")"
"$ADB" shell am broadcast -a com.example.mdmpoc.action.SYNC_NOW -n com.example.mdmpoc/.sync.SyncTriggerReceiver >/dev/null
for _ in $(seq 1 20); do
  APPLIED="$(curl -fsS "${AUTH[@]}" "$BACKEND_URL/api/devices" | python3 -c 'import json,sys
target = int(sys.argv[1])
devices = json.load(sys.stdin)["devices"]
print("yes" if any(d["applied_policy_version"] == target for d in devices) else "no")' "$VERSION" 2>/dev/null || echo no)"
  [ "$APPLIED" = "yes" ] && break
  sleep 1
done
sleep 3
"$ADB" shell am start -a android.intent.action.MAIN -c android.intent.category.HOME >/dev/null 2>&1 || true
sleep 2
RESUMED="$(resumed)"
printf '%s\n' "$RESUMED"
printf '%s' "$RESUMED" | grep -q "$KIOSK_PACKAGE" && die "kiosk app is still the home activity after clearing policy"

say "PASS: kiosk policy applied, lock task entered, BACK blocked, and policy cleared (v$VERSION)"
