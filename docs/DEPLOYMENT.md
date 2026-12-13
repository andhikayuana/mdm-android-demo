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

Local secrets live in `backend/.dev.vars` (gitignored). Copy the example after cloning:

```bash
cp backend/.dev.vars.example backend/.dev.vars
# edit JWT_SECRET before sharing a machine
```

For a deployed Worker, set the secret instead of committing it:

```bash
cd backend
npx wrangler secret put JWT_SECRET
```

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

### Automated E2E (enrollment → camera disable)

With the backend running and one emulator booted:

```bash
scripts/e2e-camera.sh
```

The script logs in, resets the camera policy, builds/installs the DPC, provisions Device Owner (with retries), enrolls through Maestro, flips `camera_disabled`, syncs, checks camera enforcement (`logcat`, falling back to `dumpsys device_policy` on builds that do not log), verifies the applied policy version, and checks the audit trail. Override `BACKEND_URL`, `ANDROID_SERVER_URL`, `GROUP_NAME`, or credentials with environment variables.

Manual variant: create a token from the admin UI and run `maestro test -e SERVER_URL=http://10.0.2.2:8787 -e ENROLL_TOKEN=$TOKEN android-dpc/maestro/enrollment-and-sync.yaml`.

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

### QR provisioning

1. Build a signed release APK and upload it to the R2 bucket:
   `source ~/.config/mdm-demo/keystore.env && (cd android-dpc && ./gradlew :app:assembleRelease)`
   `cd backend && wrangler r2 object put mdm-poc-artifacts/dpc.apk --file=../android-dpc/app/build/outputs/apk/release/app-release.apk --content-type=application/vnd.android.package-archive --remote`
2. Generate a setup-wizard QR: `scripts/provisioning-qr.sh` (defaults to the deployed Worker and `/downloads/dpc.apk`; override `SERVER_URL`, `APK_URL`, `APK`, or `OUT_DIR`). It creates a one-time token, computes the APK and signing-certificate SHA-256 checksums, and writes an SVG plus JSON payload to `/tmp`.
3. Factory-reset a device/emulator, tap the setup wizard six times, scan the QR, and let it download the signed APK and provision the DPC as Device Owner. The DPC reads `PROVISIONING_ADMIN_EXTRAS_BUNDLE` and auto-enrolls through `ProvisioningEnrollWorker`.
4. The QR embeds a one-time token: treat the SVG/JSON as a secret and regenerate it if the scan is delayed.

### Kiosk demo

1. Build and install both APKs: `cd android-dpc && ./gradlew assembleDebug`, then install `app/build/outputs/apk/debug/app-debug.apk` and `kiosk-demo/build/outputs/apk/debug/kiosk-demo-debug.apk`.
2. Set the group policy `"kiosk_package": "com.example.kioskdemo"`, sync the device, then press **Home**. The DPC allowlists the package, makes it HOME, disables the status bar/keyguard, and the kiosk app enters lock task; **Back** and other apps are blocked.
3. To remove it, set `"kiosk_package": null` and sync. The DPC clears HOME/lock-task state, restores the status bar, and broadcasts the kiosk exit intent.
4. Automated: `scripts/e2e-kiosk.sh` runs the full enable/clear cycle through Maestro and ADB.

Recovery: if a device is stuck in lock task, `adb shell am force-stop com.example.kioskdemo` and set the launcher home with `adb shell cmd package set-home-activity com.google.android.apps.nexuslauncher/.NexusLauncherActivity`.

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
| Cleartext HTTP blocked | Debug builds allow cleartext (`src/debug/res/xml/network_security_config.xml`); release builds require HTTPS. Use the debug APK for local demos. |

## 6. Hardening and production notes

### Backend

- **Secrets:** `JWT_SECRET` comes from `.dev.vars` locally and `wrangler secret` when deployed. No secret is committed; `wrangler.jsonc` has no default.
- **Rate limiting:** login is limited to 10 requests/minute per IP and enrollment to 20/minute. Exceeded requests return `429`, write a `RATE_LIMITED` audit entry, and are stored in the `rate_limits` D1 table.
- **Audit immutability:** migration `0004_audit_immutable.sql` adds `BEFORE UPDATE`/`BEFORE DELETE` triggers that abort with `audit log is append-only`. Retention is therefore a manual export/cleanup decision.
- **Token rotation:** `POST /api/devices/me/rotate-token` (device auth) issues a new device token and invalidates the old one; audited as `DEVICE_TOKEN_ROTATED`.
- **Device revocation:** `DELETE /api/devices/:id` (SUPER_ADMIN only) removes the device and its queued commands; audited as `DEVICE_REMOVED`. The device's next sync returns `401`.
- **Password hashing:** PBKDF2-SHA256 with 100k iterations keeps within Workers CPU limits. Move to Argon2id or an identity provider for production.
- **Deployment:** the demo Worker is deployed at `https://mdm-poc-backend.yuana.workers.dev` with D1 `mdm-poc`, the `PushRelay` Durable Object, and the `mdm-poc-artifacts` R2 bucket. Reproduce with `wrangler d1 create mdm-poc`, update `database_id`, `wrangler r2 bucket create mdm-poc-artifacts`, `wrangler secret put JWT_SECRET`, `wrangler d1 migrations apply DB --remote`, `wrangler d1 execute DB --remote --file=seed.sql`, and `wrangler deploy`.

### Android

- **Cleartext:** allowed only in debug builds. Release builds use `cleartextTrafficPermitted="false"`, so point them at an HTTPS backend.
- **Release signing:** provide `MDM_KEYSTORE`, `MDM_KEYSTORE_PASSWORD`, `MDM_KEY_ALIAS`, and `MDM_KEY_PASSWORD` to sign `assembleRelease`. Without them the release APK is built unsigned.
- **R8/ProGuard:** release builds enable `minifyEnabled` + `shrinkResources`; `app/proguard-rules.pro` keeps kotlinx-serialization and silences optional Tink annotations.
- **Known PoC limits:** push uses a foreground-service WebSocket (WorkManager polling is the fallback); reseller/DPCM zero-touch is not implemented, and `androidx.security:security-crypto` is deprecated upstream.

### API summary

| Method | Path | Role |
| :--- | :--- | :--- |
| POST | `/api/auth/login` | public (rate-limited) |
| GET/POST | `/api/groups`, `PUT /api/groups/:id/policy` | read: all roles, write: SUPER_ADMIN/OPERATOR |
| POST/GET | `/api/enrollment-tokens` | create: SUPER_ADMIN/OPERATOR, list: all roles (metadata only) |
| DELETE | `/api/enrollment-tokens/:id` | SUPER_ADMIN/OPERATOR (unused tokens only) |
| GET/POST | `/api/devices`, `/api/devices/:id/commands` | read: all roles, commands: SUPER_ADMIN/OPERATOR |
| DELETE | `/api/devices/:id` | SUPER_ADMIN |
| POST | `/api/devices/enroll` | public with one-time token (rate-limited) |
| GET | `/api/devices/me/sync` | device token |
| POST | `/api/devices/me/telemetry`, `/api/devices/me/commands/:id/ack` | device token |
| POST | `/api/devices/me/rotate-token` | device token |
| GET | `/api/devices/me/ws` | device token (WebSocket) |
| POST | `/api/provisioning/qr` | SUPER_ADMIN/OPERATOR |
| GET | `/api/audit-logs` | all roles |
| GET/PUT | `/api/users`, `/api/users/:id/role` | SUPER_ADMIN |
