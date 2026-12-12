import { Hono } from 'hono'
import { adminAuth } from '../auth'
import { serializeAudit } from '../audit'
import type { AppEnv, AuditRow } from '../types'

export const auditRoutes = new Hono<AppEnv>()

auditRoutes.use('*', adminAuth)

auditRoutes.get('/', async (c) => {
  const action = c.req.query('action')
  const actorType = c.req.query('actor_type')
  const targetId = c.req.query('target_id')
  const limit = Math.min(Number(c.req.query('limit') ?? 50) || 50, 200)
  const offset = Math.max(Number(c.req.query('offset') ?? 0) || 0, 0)

  const conditions: string[] = []
  const params: (string | number)[] = []
  if (action) {
    conditions.push('action = ?')
    params.push(action)
  }
  if (actorType) {
    conditions.push('actor_type = ?')
    params.push(actorType)
  }
  if (targetId) {
    conditions.push('target_id = ?')
    params.push(targetId)
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

  const total = await c.env.DB.prepare(`SELECT COUNT(*) AS count FROM audit_logs ${where}`)
    .bind(...params)
    .first<{ count: number }>()
  const { results } = await c.env.DB.prepare(
    `SELECT * FROM audit_logs ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`
  )
    .bind(...params, limit, offset)
    .all<AuditRow>()

  return c.json({ total: total?.count ?? 0, limit, offset, items: results.map(serializeAudit) })
})
