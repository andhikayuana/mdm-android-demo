# Roadmap

Deliberate post-PoC gaps. Nothing here is required for the demo; each item notes the hook already in place.

## Push commands

Commands are delivered immediately over a per-device WebSocket relay implemented with a Durable Object (`backend/src/pushRelay.ts`). The Android DPC connects from `PushSocketService`; WorkManager remains the offline fallback. FCM is an optional future transport for environments that cannot keep a foreground service alive.

## Zero-touch / QR provisioning

QR/setup-wizard provisioning is implemented: `POST /api/provisioning/qr` builds the `PROVISIONING_*` extras, the DPC reads the admin extras bundle, and a worker auto-enrolls the device. The signed APK and checksums are hosted through R2 and the Worker download route. True reseller/DPCM zero-touch (Android Zero-Touch Enrollment) still requires an enterprise reseller or EMM console to register the device and deliver the payload.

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
