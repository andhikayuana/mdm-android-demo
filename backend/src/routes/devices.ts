import { Hono } from 'hono'
import { adminAuth, requireRole } from '../auth'
import { auditFromContext } from '../audit'
import { commandCreateSchema } from '../schemas'
import { createPushNotifier } from '../push'
import { groupView, publicDevice } from '../serialize'
import type { AppEnv, CommandRow, DeviceRow, GroupRow } from '../types'
import { newId, nowIso } from '../types'

export const deviceAdminRoutes = new Hono<AppEnv>()

deviceAdminRoutes.get('/', adminAuth, async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT d.*, g.name AS group_name
     FROM devices d JOIN device_groups g ON g.id = d.group_id
     ORDER BY d.enrolled_at DESC`
  ).all<DeviceRow & { group_name: string }>()
  return c.json({ devices: results.map((row) => ({ ...publicDevice(row), group_name: row.group_name })) })
})

deviceAdminRoutes.get('/:id', adminAuth, async (c) => {
  const device = await c.env.DB.prepare('SELECT * FROM devices WHERE id = ?')
    .bind(c.req.param('id'))
    .first<DeviceRow>()
  if (!device) return c.json({ error: 'device not found' }, 404)
  const group = await c.env.DB.prepare('SELECT * FROM device_groups WHERE id = ?')
    .bind(device.group_id)
    .first<GroupRow>()
  const { results: commands } = await c.env.DB.prepare(
    'SELECT * FROM device_commands WHERE device_id = ? ORDER BY created_at DESC LIMIT 50'
  )
    .bind(device.id)
    .all<CommandRow>()
  return c.json({
    device: publicDevice(device),
    group: group ? groupView(group) : null,
    commands,
  })
})

deviceAdminRoutes.delete('/:id', adminAuth, requireRole('SUPER_ADMIN'), async (c) => {
  const device = await c.env.DB.prepare('SELECT * FROM devices WHERE id = ?')
    .bind(c.req.param('id'))
    .first<DeviceRow>()
  if (!device) return c.json({ error: 'device not found' }, 404)

  await createPushNotifier(c.env).closeDevice(device.id)
  await c.env.DB.prepare('DELETE FROM device_commands WHERE device_id = ?').bind(device.id).run()
  await c.env.DB.prepare('DELETE FROM devices WHERE id = ?').bind(device.id).run()
  await auditFromContext(c, 'DEVICE_REMOVED', 'DEVICE', device.id, {
    device_uid: device.device_uid,
    group_id: device.group_id,
  })
  return c.json({ ok: true })
})

deviceAdminRoutes.post('/:id/commands', adminAuth, requireRole('SUPER_ADMIN', 'OPERATOR'), async (c) => {
  const device = await c.env.DB.prepare('SELECT * FROM devices WHERE id = ?')
    .bind(c.req.param('id'))
    .first<DeviceRow>()
  if (!device) return c.json({ error: 'device not found' }, 404)

  const body = commandCreateSchema.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'invalid command type' }, 400)

  const id = newId()
  const user = c.get('user')!
  const createdAt = nowIso()
  await c.env.DB.prepare(
    'INSERT INTO device_commands (id, device_id, type, status, result_message, created_by, created_at, acked_at) VALUES (?, ?, ?, \'PENDING\', NULL, ?, ?, NULL)'
  )
    .bind(id, device.id, body.data.type, user.id, createdAt)
    .run()

  await auditFromContext(c, 'COMMAND_QUEUED', 'DEVICE', device.id, undefined, {
    command_id: id,
    type: body.data.type,
  })
  await createPushNotifier(c.env).notifyDevice(device.id, { command_id: id, type: body.data.type })
  return c.json({ command: { id, device_id: device.id, type: body.data.type, status: 'PENDING', created_at: createdAt } }, 201)
})
