# Android Enterprise MDM PoC

An end-to-end proof of concept for Android device management: a Cloudflare Workers + D1 backend with a server-rendered admin dashboard, and a custom Kotlin Device Policy Controller (DPC) that runs in Device Owner mode.

> **Status:** proof of concept, verified end-to-end on Android 11–16 (API 30, 31, 33, 34, 35, 36) emulators, including kiosk lock task and WebSocket push. See [`docs/TEST_MATRIX.md`](docs/TEST_MATRIX.md) for results; the QR provisioning scan remains manual. It is not production-hardened; known gaps are in [`docs/ROADMAP.md`](docs/ROADMAP.md).

## Contents

- [Architecture](#architecture)
- [Screenshots](#screenshots)
- [Demo video](#demo-video)
- [Features](#features)
- [Repository layout](#repository-layout)
- [Prerequisites](#prerequisites)
- [Quickstart](#quickstart)
- [Demo walkthrough](#demo-walkthrough)
- [Policy model](#policy-model)
- [API overview](#api-overview)
- [Security model](#security-model)
- [Testing](#testing)
- [Configuration](#configuration)
- [Troubleshooting](#troubleshooting)
- [Limitations and roadmap](#limitations-and-roadmap)
- [Documentation](#documentation)
- [License](#license)

## Architecture

```text
┌───────────────────┐   enroll / sync / telemetry / ack   ┌────────────────────────────┐
│  Android DPC      │ ──────────────────────────────────▶ │  Cloudflare Worker (Hono)  │
│  Device Owner     │ ◀────────────────────────────────── │  /api/* + /ui dashboard    │
│  WebSocket push   │         policies / commands         └─────────────┬──────────────┘
└─────────┬─────────┘                                                   │
          │ adb / Maestro                                              ▼
┌─────────┴─────────┐                                         ┌────────────────────────┐
│ Emulator/device   │                                         │ D1 (SQLite)            │
│ API 26–36 tested  │                                         │ users, groups, devices │
└───────────────────┘                                         │ tokens, commands, audit│
                                                              └────────────┬───────────┘
                                                                           │ notify
                                                              ┌────────────▼───────────┐
                                                              │ Durable Object relay   │
                                                              │ (one socket per device)│
                                                              └────────────────────────┘
Admin browser ──────────────────────────────────────────────▶ /ui (server-rendered)
```

- **Backend:** TypeScript on Cloudflare Workers. Hono for routing, Zod for validation, D1 for storage, Durable Objects for the per-device WebSocket command relay, Vitest (Workers pool) for tests.
- **Android:** Kotlin + Jetpack Compose. Retrofit/OkHttp for the API, WorkManager for periodic sync, `DevicePolicyManager` for enforcement, EncryptedSharedPreferences for stored credentials.
- **E2E:** Maestro drives enrollment and sync UI flows; `scripts/e2e-camera.sh`, `scripts/e2e-kiosk.sh`, and `scripts/e2e-push.sh` verify enforcement, lock task, and WebSocket command delivery.

## Screenshots

![Admin dashboard: groups and policies](docs/images/admin-policies.png)
*Admin UI — versioned group policies.*

![Admin dashboard: devices](docs/images/admin-devices.png)
*Admin UI — enrolled devices, policy/compliance state, and remote commands.*

<img src="docs/images/device-status.png" alt="Android DPC status screen" width="320">

*Device Owner DPC after a sync: camera disabled, policy applied, patch older than the group minimum (so `NON_COMPLIANT`).*

## Demo video

[![mdm command demo](https://img.youtube.com/vi/CSIBVmibDH4/maxresdefault.jpg)](https://youtu.be/CSIBVmibDH4)

*mdm command demo — enrollment and remote command delivery. [Watch on YouTube](https://youtu.be/CSIBVmibDH4).*

## Features

**Management**

- JWT login with three roles: `SUPER_ADMIN`, `OPERATOR`, `AUDITOR`; every sensitive route is role-checked.
- Device groups with versioned policies and before/after audit snapshots.
- One-time enrollment tokens with expiry, a rendered QR code, and list/revoke management in the admin UI.
- Device inventory with model, UID, OS, security patch, policy/compliance status, and last-seen time.
- Remote commands: `SYNC_POLICY`, `LOCK_NOW`, `REBOOT`, with WebSocket wake-up and device acknowledgements.
- QR setup-wizard provisioning with a signed APK hosted via R2.
- Device detail panel with the group policy and recent command history.

**Device enforcement**

- Device Owner provisioning and a status screen with group, applied policy version, compliance, and policy summary.
- Enforced policies: camera disable, unknown-source installs, factory-reset restriction, and kiosk lock-task mode with a demo kiosk app.
- Compliance evaluation against a minimum security patch date.
- Manual **Sync Now** plus a 15-minute periodic WorkManager sync.
- Enrollment state survives restarts; 401s surface a clear "token rejected" error instead of retrying forever.

**Security and audit**

- Device tokens are stored as SHA-256 hashes and can be rotated (`DEVICE_TOKEN_ROTATED`); admins can revoke a device (SUPER_ADMIN).
- Append-only audit log enforced by D1 triggers (`BEFORE UPDATE`/`BEFORE DELETE` abort); filterable and paginated.
- Login and enrollment rate limits (per IP) with `RATE_LIMITED` audit entries.
- Debug builds allow cleartext HTTP for local demos; release builds require HTTPS.
- Release builds enable R8/resource shrinking and read signing details from environment variables.

## Repository layout

```text
backend/                  Cloudflare Worker
  migrations/             D1 schema + hardening migrations
  src/                    Hono app, auth/RBAC, routes, audit, QR, admin UI
  tests/                  Vitest suites (Workers pool + real local D1)
  test/                   Migration setup for tests
  seed.sql                Demo users and Default Group
  wrangler.jsonc          Worker, D1 binding, observability
android-dpc/              Android DPC application
  app/src/main/           Compose UI, DevicePolicyManager, sync engine, networking
  app/src/test/           JUnit tests for policy, compliance, sync
  app/src/debug/          Debug-only network security config (cleartext)
  kiosk-demo/             Minimal kiosk app for lock-task demos
  maestro/                Enrollment, reset, and sync E2E flows
docs/                     Deployment, test matrix, roadmap, screenshots
scripts/e2e-camera.sh     Full enrollment → camera-disable E2E
scripts/e2e-kiosk.sh      Kiosk policy → lock task → policy-clear E2E
scripts/e2e-push.sh       WebSocket push → background sync E2E
scripts/provisioning-qr.sh Signed APK → setup-wizard QR
prd.md                    Original product requirements
```

## Prerequisites

| Tool | Version | Notes |
| :--- | :--- | :--- |
| Node.js | 22 | Backend runtime/tooling |
| pnpm | 10 | **Use pnpm**, not npm 10 (npm crashes resolving the Vitest peer graph) |
| JDK | 17 | Android build |
| Android SDK | Platform 35, build-tools 35 | `compileSdk`/`targetSdk` 35, `minSdk` 26 |
| Android emulator | API 30/34/36 images optional | Any Device Owner–capable image works, API 26+ |
| Maestro | latest | E2E flows (`~/.maestro/bin`) |
| adb | platform-tools | Provisioning, logcat, screenshots |

## Quickstart

### 1. Backend

```bash
cd backend
pnpm install
cp .dev.vars.example .dev.vars     # required: JWT_SECRET has no default
pnpm db:migrate
pnpm db:seed
pnpm dev                           # http://localhost:8787
```

Open <http://localhost:8787> and sign in with a demo account:

| Email | Password | Role |
| :--- | :--- | :--- |
| `admin@demo.local` | `admin123` | SUPER_ADMIN |
| `operator@demo.local` | `operator123` | OPERATOR |
| `auditor@demo.local` | `auditor123` | AUDITOR |

Reset local state any time with `pnpm db:reset` (drops `.wrangler/state`, migrates, seeds).

### 2. Android DPC

```bash
cd android-dpc
./gradlew testDebugUnitTest lintDebug assembleDebug

adb install -r app/build/outputs/apk/debug/app-debug.apk
adb shell dpm set-device-owner com.example.mdmpoc/.admin.MyDeviceAdminReceiver
```

The device must have **no accounts and must not be provisioned**. Use a fresh emulator (skip the Google sign-in), or wipe it with `-wipe-data`. If provisioning fails, see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

### 3. Enroll

1. In the admin UI, open **Enrollment Tokens**, pick a group, and click **Generate**.
2. Launch **MDM DPC**; enter the backend URL and token:
   - Emulator: `http://10.0.2.2:8787`
   - Physical device: `http://<host-LAN-IP>:8787`
3. Tap **Enroll Device**. A sync runs automatically; **Sync Now** forces another.

## Demo walkthrough

1. **Enroll** a fresh Device Owner emulator with a token for **Default Group**.
2. In **Groups & Policies**, set `"camera_disabled": true` and save. The policy version increments and `POLICY_UPDATED` records before/after JSON.
3. On the device, tap **Sync Now**. The status screen shows `APPLIED` at the new version.
4. Camera access is blocked. On most builds `logcat` shows `disabled by policy` / `has been restricted`; on API 36 verify with `adb shell dumpsys device_policy | grep disable-camera`.
5. Queue **Lock**/**Reboot** from the Devices tab and sync; the command is acknowledged and `COMMAND_ACKED` appears in **Audit Logs**.
6. Sign in as the auditor: policies and commands are read-only, and a denied write produces `ACCESS_DENIED`.

Run the whole camera flow automatically (backend running, one emulator booted):

```bash
scripts/e2e-camera.sh
```

The script resets the policy, installs the debug APK, provisions Device Owner with retries, enrolls via Maestro, disables the camera, syncs, verifies enforcement, checks the applied version, and asserts the audit trail.

## Policy model

Policies are JSON on a group; every save increments `policy_version`, and devices re-apply when their applied version differs.

```json
{
  "camera_disabled": true,
  "disallow_unknown_sources": true,
  "disallow_factory_reset": false,
  "kiosk_package": null,
  "min_security_patch": "2026-01-01"
}
```

| Field | Type | Default | Effect |
| :--- | :--- | :--- | :--- |
| `camera_disabled` | boolean | `false` | `DevicePolicyManager.setCameraDisabled` |
| `disallow_unknown_sources` | boolean | `true` | `UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES` |
| `disallow_factory_reset` | boolean | `false` | `UserManager.DISALLOW_FACTORY_RESET` |
| `kiosk_package` | string \| null | `null` | Allows the package in lock task, sets it as HOME, disables status bar/keyguard; use `com.example.kioskdemo` for the demo |
| `min_security_patch` | `YYYY-MM-DD` | `2026-01-01` | Device is `COMPLIANT` when its patch date is greater than or equal to this |

Compliance is recomputed on every telemetry post; the device also computes a local fallback if the telemetry call fails.

## API overview

All admin routes require a bearer JWT; device routes require a device token.

| Method | Path | Access |
| :--- | :--- | :--- |
| POST | `/api/auth/login` | Public (rate-limited: 10/min/IP) |
| GET / POST | `/api/groups` | Read: any role · Write: SUPER_ADMIN/OPERATOR |
| PUT | `/api/groups/:id/policy` | SUPER_ADMIN/OPERATOR |
| POST | `/api/enrollment-tokens` | SUPER_ADMIN/OPERATOR (token + QR returned once) |
| GET | `/api/enrollment-tokens` | Any role (metadata + status, no raw token) |
| DELETE | `/api/enrollment-tokens/:id` | SUPER_ADMIN/OPERATOR (unused tokens only) |
| GET | `/api/devices` | Any role |
| GET | `/api/devices/:id` | Any role (detail + recent commands) |
| DELETE | `/api/devices/:id` | SUPER_ADMIN |
| POST | `/api/devices/:id/commands` | SUPER_ADMIN/OPERATOR |
| POST | `/api/devices/enroll` | Public with one-time token (rate-limited: 20/min/IP) |
| GET | `/api/devices/me/sync` | Device token |
| POST | `/api/devices/me/telemetry` | Device token |
| POST | `/api/devices/me/commands/:id/ack` | Device token |
| POST | `/api/devices/me/rotate-token` | Device token |
| GET | `/api/devices/me/ws` | Device token (WebSocket upgrade) |
| POST | `/api/provisioning/qr` | SUPER_ADMIN/OPERATOR (setup-wizard payload + QR) |
| GET | `/downloads/dpc.apk` | Public APK download for provisioning |
| GET | `/api/audit-logs` | Any role (filters + pagination) |
| GET | `/api/users` · PUT `/api/users/:id/role` | SUPER_ADMIN |

Deployment details, full request/response behavior, and production notes: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Security model

- **Instructor-facing auth:** HS256 JWTs signed with `JWT_SECRET` (from `.dev.vars` locally, `wrangler secret` when deployed). Passwords use PBKDF2-SHA256 (100k iterations) to stay within Workers CPU limits.
- **Device auth:** random 256-bit tokens; only SHA-256 hashes are stored. Rotation invalidates the old token immediately; revocation deletes the device and queued commands.
- **RBAC:** role checks on all writes; denials are audited as `ACCESS_DENIED`.
- **Rate limiting:** fixed windows in D1 for login and enrollment, returning `429` and writing `RATE_LIMITED`.
- **Audit integrity:** append-only through database triggers; the API exposes no mutation endpoints. Retention/export is a manual operation in this PoC.
- **Transport:** debug builds permit cleartext for local emulators; release builds set `cleartextTrafficPermitted="false"` and require HTTPS.
- **Secrets:** `.dev.vars`, keystores, and `keystore.properties` are gitignored; no secret is committed.

## Testing

```bash
# Backend: 31 tests, Workers runtime + local D1
cd backend
pnpm test
pnpm typecheck

# Android: 22 unit tests + Android lint
cd android-dpc
./gradlew testDebugUnitTest lintDebug assembleDebug
```

Coverage highlights:

- Backend: enrollment (valid/expired/reused), policy versioning and audit snapshots, RBAC denials, compliance dates, commands/acks, audit pagination, rate limits, audit immutability, token rotation, device revocation, WebSocket push auth, provisioning QR.
- Android: policy application and clearing (including kiosk HOME/lock-task state), non–Device Owner fallback, commands, sync reducer, sync engine (apply/no-op/failure/401/acks/telemetry fallback), policy summary.
- E2E: `scripts/e2e-camera.sh`, `scripts/e2e-kiosk.sh`, and the Maestro flows in `android-dpc/maestro/`.

CI (`.github/workflows/ci.yml`) runs backend tests/typecheck and Android unit tests/lint/debug build on pushes and pull requests.

## Configuration

| Setting | Where | Notes |
| :--- | :--- | :--- |
| `JWT_SECRET` | `backend/.dev.vars` (local) or `wrangler secret put JWT_SECRET` | Required; no default |
| `DB` D1 binding | `backend/wrangler.jsonc` | Local state under `backend/.wrangler/state` |
| Dev port | `backend/package.json` (`wrangler dev --port 8787`) | Matches Android `10.0.2.2:8787` |
| Backend URL on device | Enrollment screen | Emulator host loopback is `10.0.2.2` |
| Release signing | `MDM_KEYSTORE`, `MDM_KEYSTORE_PASSWORD`, `MDM_KEY_ALIAS`, `MDM_KEY_PASSWORD` | Without them the release APK is unsigned |

## Troubleshooting

| Symptom | Fix |
| :--- | :--- |
| Login returns 500 after cloning | Copy `.dev.vars.example` to `.dev.vars` (or set the worker secret) |
| Device cannot reach the backend | Emulator uses `http://10.0.2.2:8787`; physical devices need the host LAN IP |
| `dpm set-device-owner` fails | Remove accounts/secondary users and wipe the device; on API 36 retry a few seconds after first boot |
| Sync fails with `401` / "token rejected" | Token was rotated, the device was revoked, or the DB was reset; unenroll and enroll again |
| Camera still works after a policy change | Confirm the device shows `APPLIED` at the new version and tap **Sync Now**; API 36 does not emit the CameraService restriction log |
| Emulator will not start | It needs roughly 8 GB of free host disk for a 6 GB userdata partition |
| Kiosk app will not exit after clearing the policy | Run `scripts/e2e-kiosk.sh` for the supported flow; the DPC clears HOME/lock-task state and broadcasts the kiosk exit intent |

More: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Limitations and roadmap

- Push delivery uses a persistent WebSocket to a Durable Object; WorkManager polling remains the fallback when the socket is down. Android keeps it alive with a foreground-service notification.
- QR/setup-wizard provisioning is supported through `POST /api/provisioning/qr`; reseller/DPCM zero-touch still requires an EMM console or reseller.
- Single tenant, local users only (no SSO/OIDC), PBKDF2 rather than Argon2id, no audit export/retention automation.
- The QR provisioning scan itself is a manual factory-reset test; reseller/DPCM zero-touch is still out of scope.
- API 30/31/33/34/35/36 are in the executed matrix. The backend and WebSocket push are deployed at `https://mdm-poc-backend.yuana.workers.dev`.

See [`docs/ROADMAP.md`](docs/ROADMAP.md) for the implementation notes behind each item.

## Documentation

- [`prd.md`](prd.md) — original requirements and definition of done.
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — provisioning, demo, hardening, API details, troubleshooting.
- [`docs/TEST_MATRIX.md`](docs/TEST_MATRIX.md) — environment matrix, checklist, and executed snapshots.
- [`docs/ROADMAP.md`](docs/ROADMAP.md) — post-PoC work: push delivery, zero-touch, SSO, platform hardening.

## License

[MIT](LICENSE) © 2026 andhikayuana
