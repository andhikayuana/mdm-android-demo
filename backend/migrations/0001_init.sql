CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('SUPER_ADMIN', 'OPERATOR', 'AUDITOR')),
  created_at TEXT NOT NULL
);

CREATE TABLE device_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  policy_json TEXT NOT NULL,
  policy_version INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE TABLE enrollment_tokens (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  group_id TEXT NOT NULL REFERENCES device_groups(id),
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_by TEXT NOT NULL REFERENCES users(id)
);

CREATE TABLE devices (
  id TEXT PRIMARY KEY,
  device_uid TEXT NOT NULL UNIQUE,
  group_id TEXT NOT NULL REFERENCES device_groups(id),
  device_token_hash TEXT NOT NULL,
  model TEXT NOT NULL DEFAULT '',
  manufacturer TEXT NOT NULL DEFAULT '',
  os_version TEXT NOT NULL DEFAULT '',
  sdk_int INTEGER NOT NULL DEFAULT 0,
  security_patch TEXT NOT NULL DEFAULT '',
  applied_policy_version INTEGER NOT NULL DEFAULT 0,
  policy_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (policy_status IN ('PENDING', 'APPLIED', 'FAILED')),
  compliance_status TEXT NOT NULL DEFAULT 'NON_COMPLIANT' CHECK (compliance_status IN ('COMPLIANT', 'NON_COMPLIANT')),
  last_seen_at TEXT,
  enrolled_at TEXT NOT NULL
);

CREATE TABLE device_commands (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES devices(id),
  type TEXT NOT NULL CHECK (type IN ('SYNC_POLICY', 'LOCK_NOW', 'REBOOT')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACKED', 'FAILED')),
  result_message TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  acked_at TEXT
);

CREATE TABLE audit_logs (
  id TEXT PRIMARY KEY,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('ADMIN', 'DEVICE')),
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_devices_group ON devices(group_id);
CREATE INDEX idx_commands_device_status ON device_commands(device_id, status);
CREATE INDEX idx_audit_created ON audit_logs(created_at);
CREATE INDEX idx_audit_action ON audit_logs(action);
