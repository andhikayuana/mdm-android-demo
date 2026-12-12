INSERT OR REPLACE INTO users (id, email, password_hash, role, created_at) VALUES
  ('u-admin', 'admin@demo.local', 'pbkdf2$sha256$100000$Hp6s9apT4XviDtOkWBY5SA==$HvY1mC9AcccQfsf2GXXpNfBFqR8NoqKZTb12Ap8GtlA=', 'SUPER_ADMIN', '2026-01-01T00:00:00.000Z'),
  ('u-operator', 'operator@demo.local', 'pbkdf2$sha256$100000$LT7nhUwOJOCFAux8OV1vNQ==$Is0h/CTi+ag9sPkovFgwXsjtp45KEYrVI25FWG4ScDU=', 'OPERATOR', '2026-01-01T00:00:00.000Z'),
  ('u-auditor', 'auditor@demo.local', 'pbkdf2$sha256$100000$Z1XG1kJXQAo8rfLZzzKLrw==$us84djQ2kjjM/GfCK1etDXVc17Arf80JWSAPvJF7xTY=', 'AUDITOR', '2026-01-01T00:00:00.000Z');

INSERT OR REPLACE INTO device_groups (id, name, description, policy_json, policy_version, updated_at) VALUES
  ('g-default', 'Default Group', 'Devices enrolled without explicit grouping', '{"camera_disabled":false,"disallow_unknown_sources":true,"disallow_factory_reset":false,"kiosk_package":null,"min_security_patch":"2026-01-01"}', 1, '2026-01-01T00:00:00.000Z');
