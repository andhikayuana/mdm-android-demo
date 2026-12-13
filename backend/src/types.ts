export interface Env {
  DB: D1Database
  JWT_SECRET: string
  PUSH?: DurableObjectNamespace
  ARTIFACTS?: R2Bucket
}

export type Role = 'SUPER_ADMIN' | 'OPERATOR' | 'AUDITOR'
export type CommandType = 'SYNC_POLICY' | 'LOCK_NOW' | 'REBOOT'
export type PolicyStatus = 'PENDING' | 'APPLIED' | 'FAILED'
export type ComplianceStatus = 'COMPLIANT' | 'NON_COMPLIANT'

export interface UserRow {
  id: string
  email: string
  password_hash: string
  role: Role
  created_at: string
}

export interface GroupRow {
  id: string
  name: string
  description: string
  policy_json: string
  policy_version: number
  updated_at: string
}

export interface DeviceRow {
  id: string
  device_uid: string
  group_id: string
  device_token_hash: string
  model: string
  manufacturer: string
  os_version: string
  sdk_int: number
  security_patch: string
  applied_policy_version: number
  policy_status: PolicyStatus
  compliance_status: ComplianceStatus
  last_seen_at: string | null
  enrolled_at: string
}

export interface CommandRow {
  id: string
  device_id: string
  type: CommandType
  status: 'PENDING' | 'ACKED' | 'FAILED'
  result_message: string | null
  created_by: string
  created_at: string
  acked_at: string | null
}

export interface AuditRow {
  id: string
  actor_type: 'ADMIN' | 'DEVICE'
  actor_id: string
  action: string
  target_type: string
  target_id: string
  before_json: string | null
  after_json: string | null
  created_at: string
}

export type AppEnv = {
  Bindings: Env
  Variables: {
    user?: UserRow
    device?: DeviceRow
  }
}

export const nowIso = () => new Date().toISOString()
export const newId = () => crypto.randomUUID()
