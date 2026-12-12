import { Hono } from 'hono'
import { adminAuth, requireRole } from '../auth'
import { auditFromContext } from '../audit'
import { groupCreateSchema, policySchema } from '../schemas'
import { groupView } from '../serialize'
import type { AppEnv, GroupRow } from '../types'
import { newId, nowIso } from '../types'

export const groupRoutes = new Hono<AppEnv>()

groupRoutes.use('*', adminAuth)

groupRoutes.get('/', async (c) => {
  const { results } = await c.env.DB.prepare('SELECT * FROM device_groups ORDER BY name').all<GroupRow>()
  return c.json({ groups: results.map(groupView) })
})

groupRoutes.post('/', requireRole('SUPER_ADMIN', 'OPERATOR'), async (c) => {
  const body = groupCreateSchema.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'invalid group', issues: body.error.issues }, 400)

  const existing = await c.env.DB.prepare('SELECT id FROM device_groups WHERE name = ?')
    .bind(body.data.name)
    .first()
  if (existing) return c.json({ error: 'group name already exists' }, 409)

  const id = newId()
  const policy = policySchema.parse(body.data.policy ?? {})
  const timestamp = nowIso()
  await c.env.DB.prepare(
    'INSERT INTO device_groups (id, name, description, policy_json, policy_version, updated_at) VALUES (?, ?, ?, ?, 1, ?)'
  )
    .bind(id, body.data.name, body.data.description, JSON.stringify(policy), timestamp)
    .run()

  await auditFromContext(c, 'GROUP_CREATED', 'GROUP', id, undefined, { name: body.data.name, policy })
  const group = await c.env.DB.prepare('SELECT * FROM device_groups WHERE id = ?').bind(id).first<GroupRow>()
  return c.json({ group: groupView(group!) }, 201)
})

groupRoutes.put('/:id/policy', requireRole('SUPER_ADMIN', 'OPERATOR'), async (c) => {
  const id = c.req.param('id')
  const existing = await c.env.DB.prepare('SELECT * FROM device_groups WHERE id = ?').bind(id).first<GroupRow>()
  if (!existing) return c.json({ error: 'group not found' }, 404)

  const raw = (await c.req.json().catch(() => null)) as { policy?: unknown } | null
  const policy = policySchema.safeParse(raw?.policy ?? raw)
  if (!policy.success) return c.json({ error: 'invalid policy', issues: policy.error.issues }, 400)

  const before = groupView(existing)
  const version = existing.policy_version + 1
  const timestamp = nowIso()
  await c.env.DB.prepare(
    'UPDATE device_groups SET policy_json = ?, policy_version = ?, updated_at = ? WHERE id = ?'
  )
    .bind(JSON.stringify(policy.data), version, timestamp, id)
    .run()

  const updated = await c.env.DB.prepare('SELECT * FROM device_groups WHERE id = ?').bind(id).first<GroupRow>()
  await auditFromContext(c, 'POLICY_UPDATED', 'GROUP', id, before, groupView(updated!))
  return c.json({ group: groupView(updated!) })
})
