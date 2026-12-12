import type { Context } from 'hono'
import type { AppEnv, AuditRow } from './types'
import { newId, nowIso } from './types'

export interface AuditInput {
  actorType: 'ADMIN' | 'DEVICE'
  actorId: string
  action: string
  targetType: string
  targetId: string
  before?: unknown
  after?: unknown
}

export async function writeAudit(db: D1Database, input: AuditInput): Promise<void> {
  await db
    .prepare(
      `INSERT INTO audit_logs (id, actor_type, actor_id, action, target_type, target_id, before_json, after_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      newId(),
      input.actorType,
      input.actorId,
      input.action,
      input.targetType,
      input.targetId,
      input.before === undefined ? null : JSON.stringify(input.before),
      input.after === undefined ? null : JSON.stringify(input.after),
      nowIso()
    )
    .run()
}

export function actorOf(c: Context<AppEnv>): { type: 'ADMIN' | 'DEVICE'; id: string } {
  const user = c.get('user')
  if (user) return { type: 'ADMIN', id: user.id }
  const device = c.get('device')
  if (device) return { type: 'DEVICE', id: device.id }
  return { type: 'ADMIN', id: 'anonymous' }
}

export async function auditFromContext(
  c: Context<AppEnv>,
  action: string,
  targetType: string,
  targetId: string,
  before?: unknown,
  after?: unknown
): Promise<void> {
  const actor = actorOf(c)
  await writeAudit(c.env.DB, {
    actorType: actor.type,
    actorId: actor.id,
    action,
    targetType,
    targetId,
    before,
    after,
  })
}

export function serializeAudit(row: AuditRow) {
  return {
    ...row,
    before_json: row.before_json ? JSON.parse(row.before_json) : null,
    after_json: row.after_json ? JSON.parse(row.after_json) : null,
  }
}
