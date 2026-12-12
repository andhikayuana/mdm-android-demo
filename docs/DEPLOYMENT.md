# Deployment Guide

PoC stack: `backend/` (Hono on Cloudflare Workers + D1) and `android-dpc/` (custom Android Device Policy Controller).

## 1. Prerequisites

| Tool | Version |
| :--- | :--- |
| Node.js | 20+ (22 tested) |
| pnpm | 10+ (`npm install -g pnpm`) |
| JDK | 17 |
| Android SDK | platform 35, build-tools 35, emulator + platform-tools |
| Maestro | latest (`curl -Ls "https://get.maestro.mobile.dev" \| bash`) |

The backend installs with pnpm because npm 10 currently crashes resolving the Vitest 4 peer graph (`Cannot read properties of null (reading 'edgesOut')`). If you must use npm, run `npm install --legacy-peer-deps`.

## 2. Backend (local)

```bash
cd backend
pnpm install
pnpm db:migrate        # wrangler d1 migrations apply DB --local
pnpm db:seed           # seeds demo users + Default Group
pnpm dev               # http://localhost:8787
```

Run the backend in its own terminal. `pnpm dev` uses a local D1 database stored under `backend/.wrangler/state`.

Reset all local data:

```bash
cd backend
pnpm db:reset          # deletes .wrangler/state, re-applies migrations, re-seeds
```

### Demo accounts

| Email | Password | Role |
| :--- | :--- | :--- |
| `admin@demo.local` | `admin123` | SUPER_ADMIN |
| `operator@demo.local` | `operator123` | OPERATOR |
| `auditor@demo.local` | `auditor123` | AUDITOR |

Admin UI: open http://localhost:8787, sign in, then use the tabs for groups/policies, devices, enrollment tokens, and audit logs.

### API smoke test

```bash
curl -s -X POST http://localhost:8787/api/auth/login \
  -H 'content-type: application/json' \
  -d '{"email":"admin@demo.local","password":"admin123"}'
```

### Tests

```bash
cd backend
pnpm test          # Vitest inside workerd with a real local D1 binding
pnpm typecheck
```

## 3. Android DPC

### Build

```bash
cd android-dpc
./gradlew testDebugUnitTest
./gradlew assembleDebug
# APK: android-dpc/app/build/outputs/apk/debug/app-debug.apk
```

### Provision as Device Owner (test device / emulator)

A device can only become Device Owner while it has **no accounts and is not already provisioned**. Recommended:

1. Create/start a fresh emulator (any Google APIs image, API 26–35). `Pixel_9_Pro_API_34` is used below.
2. Do **not** sign in to any Google account and skip the setup wizard.
3. Install the APK and set the Device Owner:

```bash
adb install -r android-dpc/app/build/outputs/apk/debug/app-debug.apk
adb shell dpm set-device-owner com.example.mdmpoc/.admin.MyDeviceAdminReceiver
```

Expected output:

```text
Success: Device owner set to package com.example.mdmpoc/.admin.MyDeviceAdminReceiver
Active admin set to component com.example.mdmpoc/.admin.MyDeviceAdminReceiver
```

Verify:

```bash
adb shell dumpsys device_policy | grep -A2 "Device Owner"
```

If the device was already provisioned, wipe it first:

```bash
adb shell am broadcast -a android.intent.action.MASTER_CLEAR
# or start the emulator with: emulator -avd <name> -wipe-data
```

### Enroll and sync

1. In the admin UI open **Enrollment Tokens**, pick a group, click **Generate**. Copy the token.
2. Launch **MDM DPC** on the device.
3. Enter the backend URL:
   - Emulator: `http://10.0.2.2:8787` (`10.0.2.2` is the host loopback from inside the emulator)
   - Physical device: `http://<your-LAN-IP>:8787` (must be reachable from the device)
4. Enter the enrollment token and tap **Enroll Device**. A sync runs automatically; use **Sync Now** for manual syncs.
5. The backend device table should show the device as `APPLIED` with its OS version and security patch.

The DPC also runs a WorkManager sync every 15 minutes (the platform minimum), constrained to network connectivity.

### Maestro E2E flow

With the backend running, the device installed and set as Device Owner:

```bash
TOKEN=$(curl -s -X POST http://localhost:8787/api/enrollment-tokens \
  -H "authorization: Bearer $(curl -s -X POST http://localhost:8787/api/auth/login \
    -H 'content-type: application/json' \
    -d '{"email":"operator@demo.local","password":"operator123"}' \
    | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')" \
  -H 'content-type: application/json' \
  -d '{"group_id":"g-default"}' \
  | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')

cd android-dpc
maestro test -e SERVER_URL=http://10.0.2.2:8787 -e ENROLL_TOKEN=$TOKEN maestro/enrollment-and-sync.yaml
```

### Camera-disable demo

1. Sign in to the admin UI as `operator@demo.local`.
2. Edit **Default Group** and set `"camera_disabled": true` in the policy JSON, then **Save policy** (version increments).
3. Tap **Sync Now** on the device (or queue a `SYNC_POLICY` command from the Devices tab).
4. Verify camera enforcement:

```bash
adb logcat -d | grep -i "disabled by policy"
# CameraService: Camera 1: Access for "com.android.camera2" has been restricted
# CameraBase: ... Camera "1" disabled by policy
```

5. The device shows `APPLIED` and the change is visible in **Audit Logs** (`POLICY_UPDATED` with before/after policy JSON).

## 4. Removing Device Owner / resetting the test device

```bash
adb shell dpm remove-active-admin com.example.mdmpoc/.admin.MyDeviceAdminReceiver
adb uninstall com.example.mdmpoc
```

`remove-active-admin` only works if the admin is not the Device Owner, so for a Device Owner device do one of:

```bash
# Wipe the device (Device Owner removal also wipes data)
adb shell am broadcast -a android.intent.action.MASTER_CLEAR

# Or reset/wipe the emulator
emulator -avd <name> -wipe-data
```

Notes:

- `adb shell pm clear com.example.mdmpoc` fails while the app is Device Owner; use **Unenroll device** in the app or wipe the device.
- Reinstalling the APK with `adb install -r` keeps Device Owner and app data.

## 5. Troubleshooting

| Symptom | Fix |
| :--- | :--- |
| `Not allowed to set the device owner because there are already several users` | Remove secondary users: `adb shell pm remove-user <id>` |
| `Not allowed to set the device owner because there are already some accounts on the device` | Remove all accounts in Settings, or wipe the device and re-run before signing in |
| `Not allowed to set the device owner because the device is already provisioned` | Wipe/factory reset the emulator (`-wipe-data`) and retry |
| Device shows `NON_COMPLIANT` | Its `security_patch` is older than the group's `min_security_patch`. Update the policy or use a newer image. |
| Sync fails with connection error | Use `10.0.2.2` for emulators, check `curl http://localhost:8787/health`, ensure the device and host are on the same network for physical devices |
| `Invalid URL port` / enrollment error | Enter the full base URL including `http://` and the port, no trailing path |
| Emulator won't start: `Not enough space to create userdata partition` | Free at least ~8 GB on the host disk (AVD data partition is 6 GB) |
| Remote commands not executing immediately | WorkManager's periodic minimum is 15 minutes; tap **Sync Now** or queue `SYNC_POLICY` for the demo |
| Cleartext HTTP blocked | The PoC sets `cleartextTrafficPermitted="true"` in `network_security_config.xml`; production must use HTTPS |
