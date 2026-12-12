# Android Enterprise MDM PoC

End-to-end proof of concept for an Android Enterprise / MDM platform:

- **`backend/`** — TypeScript API + admin UI on Cloudflare Workers with D1 (SQLite), Hono, Zod, Vitest.
- **`android-dpc/`** — Kotlin Device Policy Controller (Device Owner) with Jetpack Compose, WorkManager, Retrofit, JUnit, Maestro.
- **`docs/`** — deployment guide, test matrix, and roadmap.

See [`prd.md`](prd.md) for the original requirements.

## Features

- JWT login with three roles (`SUPER_ADMIN`, `OPERATOR`, `AUDITOR`) and RBAC on every sensitive endpoint; denials are audited as `ACCESS_DENIED`.
- Device groups with versioned policies (camera, unknown sources, factory reset, kiosk packages, minimum security patch).
- One-time enrollment tokens with QR payload (and rendered QR in the admin UI).
- Device enrollment with hashed, rotatable device tokens.
- Remote commands (`LOCK_NOW`, `REBOOT`, `SYNC_POLICY`), acknowledgements, and policy/telemetry sync.
- Security patch compliance evaluation (`COMPLIANT` / `NON_COMPLIANT`).
- Append-only audit log (DB triggers reject updates/deletes) with filters and pagination.
- Server-rendered admin dashboard: groups, policies, enrollment, devices, commands, users, audit log.
- Android DPC enforces policies via `DevicePolicyManager`, supports Device Owner provisioning, manual + 15-minute WorkManager sync.

## Quickstart

```bash
# Backend (requires Node 22 + pnpm 10)
cd backend
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev                       # http://localhost:8787

# Android (requires JDK 17 + Android SDK 35)
cd android-dpc
./gradlew testDebugUnitTest assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb shell dpm set-device-owner com.example.mdmpoc/.admin.MyDeviceAdminReceiver
```

Demo accounts: `admin@demo.local / admin123`, `operator@demo.local / operator123`, `auditor@demo.local / auditor123`.

Provisioning and troubleshooting: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).
Regression checklist: [`docs/TEST_MATRIX.md`](docs/TEST_MATRIX.md).
Future work: [`docs/ROADMAP.md`](docs/ROADMAP.md).

## Demo flow

1. Sign in to the admin UI as the operator, open **Enrollment Tokens**, generate a token for a group.
2. On an emulator (`http://10.0.2.2:8787`) or a physical device (`http://<LAN-IP>:8787`), enroll the DPC and let it sync.
3. Change the group policy (for example `"camera_disabled": true`) and tap **Sync Now**; the device reports `APPLIED` and camera access is blocked.
4. Check **Audit Logs** for `ENROLLMENT_TOKEN_CREATED`, `DEVICE_ENROLLED`, `POLICY_UPDATED` (before/after), and `COMMAND_ACKED`.

## Tests

```bash
cd backend && pnpm test && pnpm typecheck
cd android-dpc && ./gradlew testDebugUnitTest lintDebug assembleDebug
```

End-to-end (backend running, Device Owner emulator):

```bash
scripts/e2e-camera.sh
```

The Maestro flow lives at `android-dpc/maestro/enrollment-and-sync.yaml`.

## Security notes

- The PoC is HTTP-only for local demos. Cleartext is permitted in debug builds only; release builds require HTTPS.
- Set `JWT_SECRET` with `wrangler secret put JWT_SECRET` outside local development; `.dev.vars` is gitignored.
- Passwords use PBKDF2-SHA256 (100k iterations) via WebCrypto. A production deployment should move to Argon2id or a managed identity provider.
- Login and enrollment are rate-limited per IP; audit rows cannot be modified once written.

## Repository layout

```text
backend/
  migrations/        D1 schema + hardening migrations
  src/               Hono app, auth, RBAC, routes, audit, admin UI
  tests/             Vitest suites (workers pool + local D1)
android-dpc/
  app/               Device Owner DPC, Compose UI, sync engine
  maestro/           E2E flow
docs/
scripts/
```
