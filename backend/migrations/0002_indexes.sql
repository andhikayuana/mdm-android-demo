CREATE UNIQUE INDEX idx_devices_token_hash ON devices(device_token_hash);
CREATE INDEX idx_commands_status ON device_commands(status, created_at);
