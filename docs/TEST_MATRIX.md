# Test Matrix

Target regression matrix for the MDM PoC. Run against a Device Owner–provisioned device or emulator for each Android version under test.

## Environments

| ID | Android version | API level | Image / device | Status |
| :--- | :--- | :--- | :--- | :--- |
| A11 | Android 11 | 30 | `Pixel_5` emulator (google_apis) | ☑ (executed) |
| A12 | Android 12 | 31 | `Pixel_5_API_31` emulator (google_apis) | ☑ (executed) |
| A13 | Android 13 | 33 | `Pixel_5_API_33` emulator (google_apis) | ☑ (executed) |
| A14 | Android 14 | 34 | `Pixel_9_Pro_API_34` emulator (Play Store) | ☑ (executed) |
| A15 | Android 15 | 35 | `Pixel_5_API_35` emulator (google_apis) | ☑ (executed) |
| A16 | Android 16 | 36 | `Pixel_Tablet` emulator (Play Store, 16 KB pages) | ☑ (executed) |

Prerequisites per device: backend reachable, fresh enrollment token, app installed, `dpm set-device-owner` succeeded, `adb logcat` available.

## Checklist

Legend: ✅ pass, ❌ fail, ⚠️ blocked/partial. Record actual result and notes per environment.

### 1. Enrollment

| # | Step | Expected | A12 | A13 | A14 | A15 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1.1 | Launch DPC before provisioning | Shows `Device Owner: NO` and enrollment screen | ☑ | ☑ | ☑ | ☑ |
| 1.2 | Provision with `adb shell dpm set-device-owner com.example.mdmpoc/.admin.MyDeviceAdminReceiver` | `Success: Device owner set...` | ☑ | ☑ | ☑ | ☑ |
| 1.3 | Launch DPC after provisioning | Shows `Device Owner: YES` | ☑ | ☑ | ☑ | ☑ |
| 1.4 | Enroll with a valid one-time token | Device saved in backend, status screen shown, `DEVICE_ENROLLED` audit entry | ☑ | ☑ | ☑ | ☑ |
| 1.5 | Re-use the same token on another device | Enrollment rejected (`enrollment token already used`), no device row | ☐ | ☐ | ☐ | ☐ |
| 1.6 | Enroll with an expired token | Enrollment rejected (`enrollment token expired`) | ☐ | ☐ | ☐ | ☐ |
| 1.7 | Wait for WorkManager or tap **Sync Now** | Telemetry reports OS version, SDK, security patch; backend shows `APPLIED` | ☑ | ☑ | ☑ | ☑ |

### 2. Camera disable

| # | Step | Expected | A12 | A13 | A14 | A15 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 2.1 | Operator sets `"camera_disabled": true`, saves policy | `policy_version` increments; `POLICY_UPDATED` audit has before/after | ☑ | ☑ | ☑ | ☑ |
| 2.2 | Device sync (manual or command) | Device reports `APPLIED` at the new version | ☑ | ☑ | ☑ | ☑ |
| 2.3 | Open camera app | Camera access blocked by policy; logcat shows `disabled by policy` / `Access ... restricted` | ☑ | ☑ | ☑ | ☑ |
| 2.4 | Operator sets `"camera_disabled": false`, device syncs | Camera works again | ☐ | ☐ | ☐ | ☐ |

### 3. Unknown sources restriction

| # | Step | Expected | A12 | A13 | A14 | A15 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 3.1 | Policy `disallow_unknown_sources: true`, device syncs | `UserManager.DISALLOW_INSTALL_UNKNOWN_SOURCES` set; installing an APK from unknown source is blocked | ☐ | ☐ | ☐ | ☐ |
| 3.2 | Policy set to `false`, device syncs | Restriction cleared; unknown-source install no longer blocked by policy | ☐ | ☐ | ☐ | ☐ |

### 4. Factory reset restriction

| # | Step | Expected | A12 | A13 | A14 | A15 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 4.1 | Policy `disallow_factory_reset: true`, device syncs | `DISALLOW_FACTORY_RESET` set; Settings factory reset blocked | ☐ | ☐ | ☐ | ☐ |
| 4.2 | Policy set to `false`, device syncs | Restriction cleared | ☐ | ☐ | ☐ | ☐ |

### 5. Remote commands

| # | Step | Expected | A12 | A13 | A14 | A15 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 5.1 | Operator queues `LOCK_NOW`, device syncs | Device locks; command `ACKED`; `COMMAND_QUEUED` + `COMMAND_ACKED` audit entries | ☐ | ☐ | ☐ | ☐ |
| 5.2 | Operator queues `SYNC_POLICY`, device syncs | Policy re-fetched/re-applied; command `ACKED` | ☑ | ☑ | ☑ | ☑ |
| 5.3 | Operator queues `REBOOT`, device syncs | Device reboots; command acknowledged once it comes back and syncs (may remain `PENDING` until then) | ☐ | ☐ | ☐ | ☐ |
| 5.4 | Trigger a command while app is not Device Owner | Command reported `FAILED` with a clear message | ☐ | ☐ | ☐ | ☐ |

### 6. Compliance

| # | Step | Expected | A12 | A13 | A14 | A15 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 6.1 | `security_patch` ≥ `min_security_patch` (e.g. min `2020-01-01`) | `COMPLIANT` on device and backend | ☐ | ☐ | ☑ | ☐ |
| 6.2 | `security_patch` < `min_security_patch` (e.g. min `2099-01-01`) | `NON_COMPLIANT` on device and backend | ☐ | ☐ | ☐ | ☐ |

### 7. RBAC and audit

| # | Step | Expected | A12 | A13 | A14 | A15 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 7.1 | AUDITOR opens dashboard | Read-only: no Save policy / command buttons; GETs succeed | ☐ | ☐ | ☐ | ☐ |
| 7.2 | AUDITOR calls `PUT /api/groups/:id/policy` | `403` and `ACCESS_DENIED` audit entry with actor id | ☐ | ☐ | ☐ | ☐ |
| 7.3 | AUDITOR queues a remote command | `403` and `ACCESS_DENIED` audit entry | ☐ | ☐ | ☐ | ☐ |
| 7.4 | OPERATOR changes a policy | Success; policy editor available | ☐ | ☐ | ☑ | ☐ |
| 7.5 | Audit log filter by `action`, `actor_type`, `target_id` | Filtered, paginated results | ☐ | ☐ | ☑ | ☐ |
| 7.6 | Attempt to update/delete audit rows via API | No such endpoints exist (append-only) | ☐ | ☐ | ☐ | ☐ |

### 8. Kiosk lock task

| # | Step | Expected | A11 | A12 | A13 | A14 | A15 | A16 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 8.1 | Install `kiosk-demo`, set `"kiosk_package": "com.example.kioskdemo"`, sync, press Home | Kiosk app is HOME, status bar/keyguard disabled, lock task active | ☑ | ☑ | ☑ | ☐ | ☑ | ☐ |
| 8.2 | Press Back while locked | Kiosk remains foreground; no escape | ☑ | ☑ | ☑ | ☐ | ☑ | ☐ |
| 8.3 | Set `"kiosk_package": null` and sync | DPC clears HOME/lock-task state; kiosk exits to the launcher | ☑ | ☑ | ☑ | ☐ | ☑ | ☐ |

### 9. QR provisioning

| # | Step | Expected | Status |
| :--- | :--- | :--- | :--- |
| 9.1 | Build the payload and checksums | Backend validates HTTPS URL, base64url checksums, unused token; QR SVG returned | ☑ automated (31 backend tests) |
| 9.2 | Download the signed APK from the Worker | HTTPS 200, correct size/content type, checksum matches | ☑ executed |
| 9.3 | Factory-reset device scans the QR | Setup wizard downloads the APK, provisions Device Owner, DPC auto-enrolls | ☐ manual test pending |

## Automated coverage

Backend (`cd backend && pnpm test`, 31 tests):

- Enrollment: valid token, expired token, reused token, unknown token, QR SVG generation.
- Enrollment token management: metadata-only list with derived status, revoke unused token + audit, used-token `409`, auditor list-only access.
- Policy update: version increment and before/after audit snapshots, invalid policy rejection.
- RBAC: AUDITOR receives `403` and `ACCESS_DENIED` is logged; read access allowed; user management restricted.
- Compliance: ISO date comparison; telemetry `COMPLIANT`/`NON_COMPLIANT`.
- Commands: pending command returned by sync, ack persists and is audited.
- Audit queries: action filter and pagination without duplicate rows.
- Hardening: login rate limit with `RATE_LIMITED` audit, DB-level audit immutability, device token rotation, SUPER_ADMIN-only device revocation, and WebSocket push endpoint auth.
- Provisioning: setup-wizard extras/checksums, HTTPS URL validation, RBAC, used-token rejection.

Android (`cd android-dpc && ./gradlew testDebugUnitTest`, 22 tests):

- `PolicyApplier`: camera/restrictions/kiosk application (HOME, status bar, keyguard), clearing restrictions, missing kiosk package, non–Device Owner fallback, lock/reboot commands, unsupported command.
- `ComplianceEvaluator`: patch date comparison and status mapping.
- `SyncReducer`: sync state reduction including policy summary.
- `SyncEngine`: policy apply/no-op, failed apply, 401 handling, command acknowledgement, telemetry fallback.
- `PolicySummary`: human-readable policy description.
- `PushUrls`: HTTP→WebSocket URL mapping and command notification detection.

E2E (`scripts/e2e-camera.sh`): resets enrollment, sets Device Owner (with retries), enrolls through `maestro/enrollment-and-sync.yaml`, flips the camera policy, syncs through `maestro/sync-only.yaml`, verifies camera enforcement, the device's applied policy version, and the audit trail.

## Executed result snapshots

### Android 14 (API 34, `Pixel_9_Pro_API_34`)

| Check | Result |
| :--- | :--- |
| Backend `pnpm test` | 13/13 passing |
| Android `./gradlew testDebugUnitTest` | 12/12 passing |
| Device Owner provisioning | Pass |
| Enrollment via Maestro | Pass |
| Policy update v2 → v3 | Pass (`APPLIED`, `COMPLIANT`) |
| Camera disable enforcement | Pass (CameraService: `disabled by policy`) |
| Audit trail (`DEVICE_ENROLLED`, `POLICY_UPDATED`, `COMMAND_QUEUED`, `COMMAND_ACKED`) | Pass |

### Android 11 (API 30, `Pixel_5`)

| Check | Result |
| :--- | :--- |
| Backend `pnpm test` | 31/31 passing |
| Android `./gradlew testDebugUnitTest` | 22/22 passing |
| Device Owner provisioning | Pass |
| Enrollment via Maestro | Pass |
| Policy update → new version | Pass (`APPLIED`, `COMPLIANT`) |
| Camera disable enforcement | Pass (CameraService: `disabled by policy`) |
| Applied version + audit trail checks in `e2e-camera.sh` | Pass |

### Android 16 (API 36, `Pixel_Tablet`)

| Check | Result |
| :--- | :--- |
| Backend `pnpm test` | 31/31 passing |
| Android `./gradlew testDebugUnitTest` | 22/22 passing |
| Device Owner provisioning | Pass (needed one retry immediately after first boot) |
| Enrollment via Maestro | Pass |
| Policy update → new version | Pass (`APPLIED`) |
| Camera disable enforcement | Pass (`dumpsys device_policy` reports `disable-camera`; CameraService emits no restriction log on this build) |
| Applied version + audit trail checks in `e2e-camera.sh` | Pass |

### Android 15 (API 35, `Pixel_5_API_35`)

| Check | Result |
| :--- | :--- |
| Backend `pnpm test` | 31/31 passing |
| Android `./gradlew testDebugUnitTest` | 22/22 passing |
| Device Owner provisioning | Pass |
| Enrollment via Maestro | Pass |
| Policy update → new version | Pass (`APPLIED`) |
| Camera disable enforcement | Pass (CameraService: `has been restricted`) |
| Kiosk lock task + policy clear | Pass (`e2e-kiosk.sh`) |
| WebSocket push to backgrounded DPC | Pass (`e2e-push.sh`, `SYNC_POLICY` ACK in <1s) |
| Applied version + audit trail checks in `e2e-camera.sh` | Pass |

### Android 13 (API 33, `Pixel_5_API_33`)

| Check | Result |
| :--- | :--- |
| Backend `pnpm test` | 31/31 passing |
| Android `./gradlew testDebugUnitTest` | 22/22 passing |
| Device Owner provisioning | Pass |
| Enrollment via Maestro | Pass |
| Policy update → new version | Pass (`APPLIED`) |
| Camera disable enforcement | Pass (CameraService: `has been restricted`; `disable-camera` in DPM) |
| Kiosk lock task + policy clear | Pass (`e2e-kiosk.sh`) |
| WebSocket push to backgrounded DPC | Pass (`e2e-push.sh`, `SYNC_POLICY` ACK in <1s) |
| Applied version + audit trail checks in `e2e-camera.sh` | Pass |

### Android 12 (API 31, `Pixel_5_API_31`)

| Check | Result |
| :--- | :--- |
| Backend `pnpm test` | 31/31 passing |
| Android `./gradlew testDebugUnitTest` | 22/22 passing |
| Device Owner provisioning | Pass |
| Enrollment via Maestro | Pass |
| Policy update → new version | Pass (`APPLIED`) |
| Camera disable enforcement | Pass (CameraService: `disabled by policy`) |
| Kiosk lock task + policy clear | Pass (`e2e-kiosk.sh`) |
| WebSocket push to backgrounded DPC | Pass (`e2e-push.sh`, `SYNC_POLICY` ACK in <1s) |
| Applied version + audit trail checks in `e2e-camera.sh` | Pass |

Notes:

- On API 36, `dpm set-device-owner` can fail with a spurious "already some accounts" error during the first boot; the script retries five times.
- On API 36, `adb shell pm clear` is blocked for the Device Owner app; the script unenrolls through the app UI instead.
- API 31, 33, and 35 are now executed; API 30/34/36 were executed earlier. Provisioning QR scan remains manual because it requires a factory-reset device and a camera/QR scanner.
