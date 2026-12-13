#!/usr/bin/env bash
set -euo pipefail

BACKEND_URL="${BACKEND_URL:-http://localhost:8787}"
ANDROID_SERVER_URL="${ANDROID_SERVER_URL:-http://10.0.2.2:8787}"
GROUP_NAME="${GROUP_NAME:-Default Group}"
EMAIL="${MDM_ADMIN_EMAIL:-admin@demo.local}"
PASSWORD="${MDM_ADMIN_PASSWORD:-admin123}"
ADB="${ADB:-adb}"
MAESTRO="${MAESTRO:-maestro}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APK="$ROOT/android-dpc/app/build/outputs/apk/debug/app-debug.apk"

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

GROUP_JSON="$(curl -fsS "${AUTH[@]}" "$BACKEND_URL/api/groups" | json_group)"
GROUP_ID="$(printf '%s' "$GROUP_JSON" | json_field id)"

set_policy() {
  local camera="$1"
  curl -fsS -X PUT "${AUTH[@]}" "$BACKEND_URL/api/groups/$GROUP_ID/policy" \
    -d "{\"policy\":{\"camera_disabled\":$camera,\"disallow_unknown_sources\":true,\"disallow_factory_reset\":false,\"kiosk_package\":null,\"min_security_patch\":\"2026-01-01\"}}" \
    | json_field group >/dev/null
  curl -fsS "${AUTH[@]}" "$BACKEND_URL/api/groups" | json_group | json_field policy_version
}

say "Resetting camera policy to enabled"
set_policy false >/dev/null

say "Building and installing the DPC"
(cd "$ROOT/android-dpc" && ./gradlew assembleDebug -q)
"$ADB" install -r "$APK" >/dev/null
"$ADB" shell pm clear com.example.mdmpoc >/dev/null 2>&1 || true
"$ADB" shell settings put secure stylus_handwriting_enabled 0 >/dev/null 2>&1 || true

is_device_owner() {
  "$ADB" shell dumpsys device_policy 2>/dev/null | awk '
    /Device Owner:/ { in_owner = 1 }
    in_owner && /package=com.example.mdmpoc/ { found = 1 }
    in_owner && /^[[:space:]]*$/ { in_owner = 0 }
    END { exit(found ? 0 : 1) }'
}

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

say "Creating enrollment token"
TOKEN_JSON="$(curl -fsS -X POST "${AUTH[@]}" "$BACKEND_URL/api/enrollment-tokens" \
  -d "{\"group_id\":\"$GROUP_ID\"}")"
ENROLL_TOKEN="$(printf '%s' "$TOKEN_JSON" | json_token)"

say "Resetting any existing enrollment"
"$MAESTRO" test "$ROOT/android-dpc/maestro/reset-enrollment.yaml"

say "Enrolling via Maestro"
"$MAESTRO" test -e SERVER_URL="$ANDROID_SERVER_URL" -e ENROLL_TOKEN="$ENROLL_TOKEN" \
  "$ROOT/android-dpc/maestro/enrollment-and-sync.yaml"

say "Disabling camera policy and syncing"
VERSION="$(set_policy true)"
"$ADB" logcat -c
"$MAESTRO" test "$ROOT/android-dpc/maestro/sync-only.yaml"

say "Launching camera and checking enforcement log"
"$ADB" shell am start -a android.media.action.STILL_IMAGE_CAMERA >/dev/null 2>&1 || true
sleep 3
LOG="$("$ADB" logcat -d | grep -Ei 'CameraService.*(restricted|disabled by policy)|CameraBase.*disabled by policy' || true)"
if [ -z "$LOG" ]; then
  if "$ADB" shell dumpsys device_policy | grep -q disable-camera; then
    LOG="device_policy reports disable-camera (CameraService log not emitted on this API level)"
  else
    "$ADB" logcat -d | tail -40 >&2
    die "camera restriction not found in logcat or device policy"
  fi
fi
printf '%s\n' "$LOG" | tail -3

say "Verifying device applied policy v$VERSION"
DEVICES="$(curl -fsS "${AUTH[@]}" "$BACKEND_URL/api/devices")"
printf '%s' "$DEVICES" | python3 -c 'import json,sys
version = int(sys.argv[1])
devices = json.load(sys.stdin)["devices"]
if not any(d["applied_policy_version"] == version and d["policy_status"] == "APPLIED" for d in devices):
    sys.exit("no device applied policy version " + str(version))
print("device applied v" + str(version))' "$VERSION"

say "Checking audit trail"
curl -fsS "${AUTH[@]}" "$BACKEND_URL/api/audit-logs?action=POLICY_UPDATED" | python3 -c 'import json,sys
total = json.load(sys.stdin)["total"]
if total < 2:
    sys.exit("expected POLICY_UPDATED audit rows, got " + str(total))
print("POLICY_UPDATED rows: " + str(total))'

say "PASS: enrollment, policy change, camera enforcement, and audit trail verified"
