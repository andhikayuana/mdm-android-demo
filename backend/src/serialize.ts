import type { DeviceRow, GroupRow } from './types'
import { parsePolicy } from './schemas'

export function publicDevice(row: DeviceRow) {
  const { device_token_hash: _ignored, ...rest } = row
  return rest
}

export function groupView(row: GroupRow) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    policy: parsePolicy(row.policy_json),
    policy_version: row.policy_version,
    updated_at: row.updated_at,
  }
}
