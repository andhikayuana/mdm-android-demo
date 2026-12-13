import { Hono } from 'hono'
import { deviceAuth, randomToken, sha256Hex } from '../auth'
import { auditFromContext } from '../audit'
import { checkRateLimit } from '../ratelimit'
import { createPushNotifier } from '../push'
import { ackSchema, enrollSchema, parsePolicy, telemetrySchema } from '../schemas'
import { groupView, publicDevice } from '../serialize'
import { isPatchCompliant } from '../compliance'
import type { AppEnv, CommandRow, DeviceRow, GroupRow } from '../types'
import { newId, nowIso } from '../types'


export const deviceRoutes = new Hono<AppEnv>()

deviceRoutes.post('/enroll', async (c) => {
  const limited = await checkRateLimit(c, 'enroll', 20, 60)
  if (limited) return limited

  const body = enrollSchema.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'invalid enrollment request', issues: body.error.issues }, 400)

  const tokenRow = await c.env.DB.prepare('SELECT * FROM enrollment_tokens WHERE token = ?')
    .bind(body.data.enroll_token)
    .first<{ id: string; group_id: string; expires_at: string; used_at: string | null }>()
  if (!tokenRow) return c.json({ error: 'invalid enrollment token' }, 401)
  if (tokenRow.used_at) return c.json({ error: 'enrollment token already used' }, 401)
  if (new Date(tokenRow.expires_at).getTime() < Date.now()) return c.json({ error: 'enrollment token expired' }, 401)

  const group = await c.env.DB.prepare('SELECT * FROM device_groups WHERE id = ?')
    .bind(tokenRow.group_id)
    .first<GroupRow>()
  if (!group) return c.json({ error: 'group not found' }, 404)

  const deviceToken = randomToken(32)
  const deviceTokenHash = await sha256Hex(deviceToken)
  const timestamp = nowIso()
  const existing = await c.env.DB.prepare('SELECT * FROM devices WHERE device_uid = ?')
    .bind(body.data.device_uid)
    .first<DeviceRow>()

  const deviceId = existing?.id ?? newId()
  if (existing) {
    await c.env.DB.prepare(
      `UPDATE devices SET group_id = ?, device_token_hash = ?, model = ?, manufacturer = ?, os_version = ?,
         sdk_int = ?, security_patch = ?, applied_policy_version = 0, policy_status = 'PENDING',
         last_seen_at = ?, enrolled_at = ? WHERE id = ?`
    )
      .bind(
        group.id,
        deviceTokenHash,
        body.data.model,
        body.data.manufacturer,
        body.data.os_version,
        body.data.sdk_int,
        body.data.security_patch,
        timestamp,
        timestamp,
        deviceId
      )
      .run()
  } else {
    await c.env.DB.prepare(
      `INSERT INTO devices (id, device_uid, group_id, device_token_hash, model, manufacturer, os_version,
         sdk_int, security_patch, applied_policy_version, policy_status, compliance_status, last_seen_at, enrolled_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'PENDING', 'NON_COMPLIANT', ?, ?)`
    )
      .bind(
        deviceId,
        body.data.device_uid,
        group.id,
        deviceTokenHash,
        body.data.model,
        body.data.manufacturer,
        body.data.os_version,
        body.data.sdk_int,
        body.data.security_patch,
        timestamp,
        timestamp
      )
      .run()
  }

  await c.env.DB.prepare('UPDATE enrollment_tokens SET used_at = ? WHERE id = ?').bind(timestamp, tokenRow.id).run()
  c.set('device', (await c.env.DB.prepare('SELECT * FROM devices WHERE id = ?').bind(deviceId).first<DeviceRow>())!)
  await auditFromContext(c, 'DEVICE_ENROLLED', 'DEVICE', deviceId, undefined, {
    device_uid: body.data.device_uid,
    group_id: group.id,
    model: body.data.model,
  })

  return c.json({ device_id: deviceId, device_token: deviceToken, group_id: group.id, group_name: group.name })
})

deviceRoutes.use('/me/*', deviceAuth)

deviceRoutes.get('/me/ws', async (c) => {
  if (c.req.header('upgrade')?.toLowerCase() !== 'websocket') {
    return c.json({ error: 'expected websocket upgrade' }, 426)
  }
  const relay = c.env.PUSH
  if (!relay) return c.json({ error: 'push relay not configured' }, 501)
  const device = c.get('device')!
  return relay.get(relay.idFromName(device.id)).fetch(c.req.raw)
})

deviceRoutes.post('/me/rotate-token', async (c) => {
  const device = c.get('device')!
  const deviceToken = randomToken(32)
  const deviceTokenHash = await sha256Hex(deviceToken)
  await c.env.DB.prepare('UPDATE devices SET device_token_hash = ? WHERE id = ?')
    .bind(deviceTokenHash, device.id)
    .run()
  await createPushNotifier(c.env).closeDevice(device.id)
  await auditFromContext(c, 'DEVICE_TOKEN_ROTATED', 'DEVICE', device.id)
  return c.json({ device_token: deviceToken })
})

deviceRoutes.get('/me/sync', async (c) => {
  const device = c.get('device')!
  const group = await c.env.DB.prepare('SELECT * FROM device_groups WHERE id = ?')
    .bind(device.group_id)
    .first<GroupRow>()
  if (!group) return c.json({ error: 'group not found' }, 404)

  const { results: commands } = await c.env.DB.prepare(
    "SELECT * FROM device_commands WHERE device_id = ? AND status = 'PENDING' ORDER BY created_at"
  )
    .bind(device.id)
    .all<CommandRow>()

  const timestamp = nowIso()
  await c.env.DB.prepare('UPDATE devices SET last_seen_at = ? WHERE id = ?').bind(timestamp, device.id).run()

  return c.json({
    device: { ...publicDevice(device), last_seen_at: timestamp },
    group: groupView(group),
    commands,
  })
})

deviceRoutes.post('/me/telemetry', async (c) => {
  const device = c.get('device')!
  const body = telemetrySchema.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'invalid telemetry', issues: body.error.issues }, 400)

  const group = await c.env.DB.prepare('SELECT * FROM device_groups WHERE id = ?')
    .bind(device.group_id)
    .first<GroupRow>()
  if (!group) return c.json({ error: 'group not found' }, 404)

  const policy = parsePolicy(group.policy_json)
  const compliance = isPatchCompliant(body.data.security_patch, policy.min_security_patch)
    ? 'COMPLIANT'
    : 'NON_COMPLIANT'
  const timestamp = nowIso()

  await c.env.DB.prepare(
    `UPDATE devices SET os_version = ?, sdk_int = ?, security_patch = ?, applied_policy_version = ?,
       policy_status = ?, compliance_status = ?, last_seen_at = ? WHERE id = ?`
  )
    .bind(
      body.data.os_version,
      body.data.sdk_int,
      body.data.security_patch,
      body.data.applied_policy_version,
      body.data.policy_status,
      compliance,
      timestamp,
      device.id
    )
    .run()

  const updated = await c.env.DB.prepare('SELECT * FROM devices WHERE id = ?').bind(device.id).first<DeviceRow>()
  return c.json({
    compliance_status: compliance,
    policy_version: group.policy_version,
    device: publicDevice(updated!),
  })
})

deviceRoutes.post('/me/commands/:id/ack', async (c) => {
  const device = c.get('device')!
  const body = ackSchema.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'invalid ack', issues: body.error.issues }, 400)

  const command = await c.env.DB.prepare('SELECT * FROM device_commands WHERE id = ?')
    .bind(c.req.param('id'))
    .first<CommandRow>()
  if (!command || command.device_id !== device.id) return c.json({ error: 'command not found' }, 404)

  const timestamp = nowIso()
  await c.env.DB.prepare('UPDATE device_commands SET status = ?, result_message = ?, acked_at = ? WHERE id = ?')
    .bind(body.data.status, body.data.result_message, timestamp, command.id)
    .run()

  await auditFromContext(c, body.data.status === 'ACKED' ? 'COMMAND_ACKED' : 'COMMAND_FAILED', 'COMMAND', command.id, {
    status: command.status,
  }, {
    status: body.data.status,
    result_message: body.data.result_message,
    type: command.type,
  })

  return c.json({ command: { ...command, status: body.data.status, result_message: body.data.result_message, acked_at: timestamp } })
})
