# Roadmap

Deliberate post-PoC gaps. Nothing here is required for the demo; each item notes the hook already in place.

## Push commands (FCM)

Commands are currently picked up by the 15-minute WorkManager sync or a manual **Sync Now**. `backend/src/push.ts` defines `PushNotifier` with a no-op implementation, and command creation already calls it. To enable push:

1. Add a `device_push_tokens` table and a device-authenticated endpoint to register the FCM token.
2. Implement `PushNotifier` with the FCM HTTP v1 API and a service account secret.
3. Have the Android app request a token and call the registration endpoint, then trigger an immediate sync on data message.
4. The app needs Google Play services and an explicit user-visible data-sync disclosure.

## Zero-touch / QR provisioning

The admin UI renders a QR code containing `{ server_url, enroll_token, group_id }`, which is consumed by the app UI. True Android provisioning requires the device to scan a payload with `PROVISIONING_*` extras, a hosted APK URL, and checksums from a reseller or EMM console. Production flow:

1. Host the signed DPC APK at an HTTPS URL.
2. Build the `PROVISIONING_DEVICE_ADMIN_PACKAGE_DOWNLOAD_LOCATION`, checksum, and signature-checksum extras.
3. Encode them in the QR format expected by setup wizard / zero-touch, with the enrollment token delivered separately or embedded in a custom key.
4. Provision on a factory-reset device before any account is added.

Current limitations: the enrollment token is single-use and short-lived; there is no APK hosting, signature checksum generation, or setup-wizard integration yet.

## Kiosk / lock task mode

Policies currently set `setCameraDisabled`, unknown-sources, factory-reset restrictions, and a `kiosk_package` value that is stored but not enforced. A kiosk mode needs:

- `setLockTaskPackages(admin, [kioskPackage])` and allow-listed system packages.
- Launching the kiosk activity (or a dedicated launcher) and handling `LOCK_TASK` exit rules.
- Status-bar / keyguard behavior and a recovery path for operators.
- Device-owner-only testing; removing the policy must be possible remotely.

## Identity and tenancy

- SSO / OIDC instead of local PBKDF2 users, plus MFA for admins.
- Multiple tenants with per-tenant data isolation (add `tenant_id`, enforce in every query, scope JWTs).
- Fine-grained permissions beyond the three roles, and API keys for automation.
- Audit export (SIEM/webhook) with retention policies.

## Android platform

- Migrate off deprecated `androidx.security:security-crypto` to the platform `EncryptedFile`/Keystore equivalent or an actively maintained library.
- Enforce certificate pinning for the HTTPS backend.
- Add a foreground notification or explicit disclosure for periodic device management.
- Consider Android Enterprise (managed configurations, Play EMM API, AMAPI) if the custom DPC is not a hard requirement.

## Test matrix

Android 12 (API 31), 13 (33), and 15 (35) rows in `docs/TEST_MATRIX.md` remain pending because matching emulator images are not installed. API 30, 34, and 36 are executed.
