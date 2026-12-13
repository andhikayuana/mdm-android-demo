#!/usr/bin/env bash
set -euo pipefail

SERVER_URL="${SERVER_URL:-https://mdm-poc-backend.yuana.workers.dev}"
APK_URL="${APK_URL:-$SERVER_URL/downloads/dpc.apk}"
EMAIL="${MDM_ADMIN_EMAIL:-admin@demo.local}"
PASSWORD="${MDM_ADMIN_PASSWORD:-admin123}"
GROUP_NAME="${GROUP_NAME:-Default Group}"
APK="${APK:-$(cd "$(dirname "$0")/.." && pwd)/android-dpc/app/build/outputs/apk/release/app-release.apk}"
OUT_DIR="${OUT_DIR:-/tmp}"
APKSIGNER="${APKSIGNER:-${ANDROID_HOME:-$HOME/Library/Android/sdk}/build-tools/35.0.0/apksigner}"

say() { printf '\n==> %s\n' "$*"; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
json_token() { python3 -c 'import json,sys; print(json.load(sys.stdin)["token"])'; }

[ -f "$APK" ] || die "signed APK not found: $APK (build with assembleRelease and the MDM_KEYSTORE variables)"
[ -x "$APKSIGNER" ] || die "apksigner not found: $APKSIGNER"

APK_SHA="$(openssl dgst -sha256 -binary "$APK" | base64 | tr '+/' '-_' | tr -d '=')"
SIG_HEX="$("$APKSIGNER" verify --print-certs "$APK" | awk -F': ' '/certificate SHA-256 digest/ {print $2; exit}')"
[ -n "$SIG_HEX" ] || die "could not read the signing certificate"
SIG_SHA="$(printf '%s' "$SIG_HEX" | xxd -r -p | base64 | tr '+/' '-_' | tr -d '=')"

say "Checking backend at $SERVER_URL"
TOKEN="$(curl -fsS -X POST "$SERVER_URL/api/auth/login" \
  -H 'content-type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}" | json_token)" \
  || die "login failed"
AUTH=(-H "authorization: Bearer $TOKEN" -H 'content-type: application/json')
GROUP_ID="$(curl -fsS "${AUTH[@]}" "$SERVER_URL/api/groups" | python3 -c 'import json,sys
groups = json.load(sys.stdin)["groups"]
match = next((g for g in groups if g["name"] == sys.argv[1]), None)
if not match: sys.exit("group not found")
print(match["id"])' "$GROUP_NAME")"

say "Creating a one-time enrollment token"
TOKEN_JSON="$(curl -fsS -X POST "${AUTH[@]}" "$SERVER_URL/api/enrollment-tokens" \
  -d "{\"group_id\":\"$GROUP_ID\"}")"
TOKEN_ID="$(printf '%s' "$TOKEN_JSON" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')"

say "Requesting the setup-wizard QR"
python3 - "$TOKEN_ID" "$APK_URL" "$APK_SHA" "$SIG_SHA" <<'PY' >/tmp/mdm-provisioning-request.json
import json,sys
print(json.dumps({
    "token_id": sys.argv[1],
    "apk_url": sys.argv[2],
    "apk_sha256": sys.argv[3],
    "signature_sha256": sys.argv[4],
}))
PY
curl -fsS -X POST "${AUTH[@]}" "$SERVER_URL/api/provisioning/qr" \
  -d @/tmp/mdm-provisioning-request.json > /tmp/mdm-provisioning-response.json

STAMP="$(date +%Y%m%d-%H%M%S)"
SVG="$OUT_DIR/mdm-provisioning-$STAMP.svg"
JSON="$OUT_DIR/mdm-provisioning-$STAMP.json"
python3 - "$SVG" "$JSON" <<'PY'
import json,sys
data=json.load(open('/tmp/mdm-provisioning-response.json'))
if 'qr_svg' not in data:
    raise SystemExit(data.get('error','unexpected response'))
open(sys.argv[1],'w').write(data['qr_svg'])
json.dump(data, open(sys.argv[2],'w'), indent=2)
print('server:', data['server_url'])
print('qr:', sys.argv[1])
print('payload:', sys.argv[2])
PY

say "PASS: scan the QR from a factory-reset setup wizard (APK: $APK_URL)"
