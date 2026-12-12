# PRD & Technical Spec: Android Enterprise / MDM Platform PoC

## 1. Objective
Build a working, end-to-end Proof of Concept (PoC) of an Android Enterprise / Mobile Device Management (MDM) platform consisting of:
1. A **Management Backend + Minimal Admin Web UI** (device enrollment, grouping, policy deployment, RBAC, immutable audit logs, security patch compliance).
2. A **Custom Android DPC (Device Policy Controller) Client** running in **Device Owner mode** that enrolls with the backend, enforces policies via `DevicePolicyManager`, executes remote commands, and reports telemetry/compliance.
3. **Milestone Documentation & Tests** (automated backend & Android tests, `DEPLOYMENT.md`, and `TEST_MATRIX.md`).

### Non-Goals (Out of Scope for PoC)
- Google Play EMM / Android Management API (AMAPI) cloud registration.
- Production FCM push server setup (use WorkManager periodic polling + manual "Sync Now" button; keep an interface hook for future FCM trigger).
- Multi-tenant billing or enterprise SSO.

---

## 2. Repository Structure & Tech Stack

Use a clean monorepo layout:
```text
mdm-poc/
├── backend/          # TypeScript, Hono, Cloudflare Workers + D1 (SQLite), Vitest
├── android-dpc/      # Kotlin, Jetpack Compose, WorkManager, Retrofit/OkHttp, JUnit + Maestro
└── docs/
    ├── DEPLOYMENT.md
    └── TEST_MATRIX.md
```

- **Backend:** TypeScript, Hono, Cloudflare Workers + D1 (local dev via `wrangler dev --local`), Zod validation, Vitest for unit/integration tests.
- **Admin UI:** Minimal server-rendered HTML or lightweight SPA served by the backend for quick demo (login/role switch, groups & policy editor, enrolled devices table, command trigger, audit log viewer).
- **Android DPC:** Kotlin, minSdk 26 (Android 8.0), targetSdk 35 (Android 15), Jetpack Compose, Material 3, Retrofit + Kotlinx Serialization, WorkManager, EncryptedSharedPreferences (or DataStore).

---

## 3. Data Model (D1 / SQLite Schema)

Create SQL migrations in `backend/migrations/0001_init.sql`:

1. **`users`**
   - `id` (TEXT PK), `email` (TEXT UNIQUE), `password_hash` (TEXT), `role` (`SUPER_ADMIN` | `OPERATOR` | `AUDITOR`), `created_at` (TEXT)
   - Seed 3 demo accounts (`admin@demo.local`, `operator@demo.local`, `auditor@demo.local`).

2. **`device_groups`**
   - `id` (TEXT PK), `name` (TEXT UNIQUE), `description` (TEXT), `policy_json` (TEXT), `policy_version` (INTEGER DEFAULT 1), `updated_at` (TEXT)
   - `policy_json` schema:
     ```json
     {
       "camera_disabled": false,
       "disallow_unknown_sources": true,
       "disallow_factory_reset": false,
       "kiosk_package": null,
       "min_security_patch": "2026-01-01"
     }
     ```

3. **`enrollment_tokens`**
   - `id` (TEXT PK), `token` (TEXT UNIQUE), `group_id` (TEXT FK -> `device_groups.id`), `expires_at` (TEXT), `used_at` (TEXT NULL), `created_by` (TEXT FK -> `users.id`)

4. **`devices`**
   - `id` (TEXT PK), `device_uid` (TEXT UNIQUE), `group_id` (TEXT FK -> `device_groups.id`), `device_token_hash` (TEXT), `model` (TEXT), `manufacturer` (TEXT), `os_version` (TEXT), `sdk_int` (INTEGER), `security_patch` (TEXT), `applied_policy_version` (INTEGER DEFAULT 0), `policy_status` (`PENDING` | `APPLIED` | `FAILED`), `compliance_status` (`COMPLIANT` | `NON_COMPLIANT`), `last_seen_at` (TEXT), `enrolled_at` (TEXT)

5. **`device_commands`**
   - `id` (TEXT PK), `device_id` (TEXT FK -> `devices.id`), `type` (`SYNC_POLICY` | `LOCK_NOW` | `REBOOT`), `status` (`PENDING` | `ACKED` | `FAILED`), `result_message` (TEXT NULL), `created_by` (TEXT FK -> `users.id`), `created_at` (TEXT), `acked_at` (TEXT NULL)

6. **`audit_logs`** (append-only; no UPDATE/DELETE endpoints)
   - `id` (TEXT PK), `actor_type` (`ADMIN` | `DEVICE`), `actor_id` (TEXT), `action` (TEXT), `target_type` (TEXT), `target_id` (TEXT), `before_json` (TEXT NULL), `after_json` (TEXT NULL), `created_at` (TEXT)

---

## 4. API Specification & RBAC Matrix

### RBAC Permissions
| Action | SUPER_ADMIN | OPERATOR | AUDITOR |
| :--- | :---: | :---: | :---: |
| Create/Edit Groups & Policies | Yes | Yes | No (403) |
| Generate Enrollment Token | Yes | Yes | No (403) |
| Trigger Remote Command (`LOCK_NOW`, `REBOOT`, `SYNC_POLICY`) | Yes | Yes | No (403) |
| Manage Users / Roles | Yes | No (403) | No (403) |
| View Devices, Policies & Audit Logs | Yes | Yes | Yes |

### Admin Endpoints (Bearer JWT auth + RBAC middleware)
- `POST /api/auth/login` -> returns JWT with `userId` and `role`.
- `GET /api/groups` / `POST /api/groups`
- `PUT /api/groups/:id/policy` -> increments `policy_version`, records `before_json` and `after_json` in `audit_logs`.
- `POST /api/enrollment-tokens` -> generates one-time token for a `group_id` + QR payload JSON (`{"server_url", "enroll_token", "group_id"}`).
- `GET /api/devices` / `GET /api/devices/:id`
- `POST /api/devices/:id/commands` -> queues `LOCK_NOW`, `REBOOT`, or `SYNC_POLICY`; writes to `audit_logs`.
- `GET /api/audit-logs` -> filterable by `action`, `actor_type`, `target_id`; paginated.

### Device Endpoints (Bearer `device_token` auth, except enroll)
- `POST /api/devices/enroll` -> validates unused, unexpired `enroll_token`, creates/updates `devices`, returns permanent `device_token` (stored hashed in DB), logs `DEVICE_ENROLLED`.
- `GET /api/devices/me/sync` -> returns current group `policy_json`, `policy_version`, and all `PENDING` `device_commands`.
- `POST /api/devices/me/telemetry` -> updates `os_version`, `sdk_int`, `security_patch`, `applied_policy_version`, `policy_status`, `last_seen_at`; evaluates `compliance_status` by comparing `security_patch >= policy.min_security_patch` (ISO `YYYY-MM-DD`).
- `POST /api/devices/me/commands/:id/ack` -> marks command `ACKED` or `FAILED` with `result_message`, logs to `audit_logs`.

Every denied RBAC request (`403`) on sensitive endpoints must also be recorded in `audit_logs` with `action = "ACCESS_DENIED"`.

---

## 5. Android DPC App Requirements (`android-dpc/`)

### Core Components
1. **`MyDeviceAdminReceiver`** (`DeviceAdminReceiver`):
   - Registered in `AndroidManifest.xml` with `android.permission.BIND_DEVICE_ADMIN` and `res/xml/device_admin_receiver.xml`.
   - Supports `onProfileProvisioningComplete` and `onEnabled`.
2. **`PolicyApplier`**:
   - Checks `dpm.isDeviceOwnerApp(context.packageName)` before enforcing privileged calls; degrades gracefully with clear error reporting if not Device Owner.
   - Applies policies from backend JSON:
     - `camera_disabled` -> `dpm.setCameraDisabled(admin, enabled)`
     - `disallow_unknown_sources` -> `addUserRestriction` / `clearUserRestriction` (`UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES`)
     - `disallow_factory_reset` -> `addUserRestriction` / `clearUserRestriction` (`UserManager.DISALLOW_FACTORY_RESET`)
     - `kiosk_package` -> `dpm.setLockTaskPackages(admin, ...)` when non-null.
   - Executes commands:
     - `LOCK_NOW` -> `dpm.lockNow()`
     - `REBOOT` -> `dpm.reboot(admin)` (API 24+)
     - `SYNC_POLICY` -> triggers immediate policy fetch & apply.
3. **`TelemetryCollector`**:
   - Collects `Build.MANUFACTURER`, `Build.MODEL`, `Build.VERSION.RELEASE`, `Build.VERSION.SDK_INT`, `Build.VERSION.SECURITY_PATCH`, and `isDeviceOwner`.
   - Uses a stable app-generated `device_uid` persisted locally.
4. **`MdmSyncWorker` (`WorkManager`)**:
   - Periodic background sync every 15 minutes (constraints: `NetworkType.CONNECTED`).
   - Flow: fetch `/api/devices/me/sync` -> apply policy if `policy_version` changed -> execute pending commands & call `/ack` -> post `/api/devices/me/telemetry`.
5. **Minimal Jetpack Compose UI (2 Screens)**:
   - **Enrollment Screen** (shown when not enrolled): Server URL input, Enrollment Token input, "Enroll Device" button, and Device Owner status badge.
   - **Device Status Screen** (shown when enrolled): Shows Device Owner status, Group name, Applied Policy Version, Compliance badge (`COMPLIANT` / `NON_COMPLIANT`), Current OS & Security Patch Level, Last Sync timestamp, and "Sync Now" button.

---

## 6. Testing & Documentation Deliverables

1. **Backend Tests (`backend/tests/`):**
   - Enrollment flow (valid token, expired token, reused token rejected).
   - Policy update increments version & creates `before/after` audit log.
   - RBAC enforcement (`AUDITOR` gets `403` on policy update & remote lock, logged as `ACCESS_DENIED`).
   - Security patch compliance calculation (`COMPLIANT` vs `NON_COMPLIANT`).
2. **Android Tests (`android-dpc/`):**
   - Unit tests for `PolicyApplier` (with mocked `DevicePolicyManager`), compliance date comparison, and sync state reducer.
   - 1 Maestro E2E flow (`maestro/enrollment-and-sync.yaml`) covering enrollment UI and manual sync trigger.
3. **`docs/DEPLOYMENT.md`:**
   - Local backend setup (`npm install`, D1 migration, seed users, `wrangler dev`).
   - Android build & ADB Device Owner provisioning command:
     ```bash
     adb shell dpm set-device-owner com.example.mdmpoc/.admin.MyDeviceAdminReceiver
     ```
   - Command to remove Device Owner / reset test device, plus troubleshooting notes (e.g., removing existing Google accounts before setting Device Owner).
4. **`docs/TEST_MATRIX.md`:**
   - Regression test checklist template across Android versions (Android 12, 13, 14, 15) covering Enrollment, Camera Disable, Unknown Sources Restriction, Remote Lock, Compliance Check, and Audit Log verification.

---

## 7. Implementation Order & Acceptance Criteria

Execute in this order and verify each milestone before moving to the next:
1. Scaffold `backend/` with D1 schema, seed script, RBAC middleware, all API endpoints, and passing Vitest suite.
2. Add minimal Admin Web UI on the backend for live demoing.
3. Scaffold `android-dpc/` with `MyDeviceAdminReceiver`, `PolicyApplier`, `TelemetryCollector`, `MdmSyncWorker`, Compose UI, and passing JUnit tests.
4. Write `docs/DEPLOYMENT.md`, `docs/TEST_MATRIX.md`, and `maestro/enrollment-and-sync.yaml`.

### Definition of Done
- `npm test` in `backend/` passes 100%.
- `./gradlew testDebugUnitTest` in `android-dpc/` passes 100%.
- An enrolled emulator/device running as Device Owner successfully disables its camera after an `OPERATOR` updates the group policy, reports `APPLIED` + `security_patch`, and the entire change appears in `/api/audit-logs`.
