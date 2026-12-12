import { Hono } from 'hono'
import { adminAuth, randomToken, requireRole } from '../auth'
import { auditFromContext } from '../audit'
import { qrSvg } from '../qr'
import { tokenCreateSchema } from '../schemas'
import type { AppEnv, GroupRow } from '../types'
import { newId, nowIso } from '../types'

export const enrollmentTokenRoutes = new Hono<AppEnv>()

enrollmentTokenRoutes.use('*', adminAuth)

enrollmentTokenRoutes.post('/', requireRole('SUPER_ADMIN', 'OPERATOR'), async (c) => {
  const body = tokenCreateSchema.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'invalid request', issues: body.error.issues }, 400)

  const group = await c.env.DB.prepare('SELECT * FROM device_groups WHERE id = ?')
    .bind(body.data.group_id)
    .first<GroupRow>()
  if (!group) return c.json({ error: 'group not found' }, 404)

  const id = newId()
  const token = randomToken(24)
  const expiresAt = new Date(Date.now() + body.data.ttl_minutes * 60_000).toISOString()
  const user = c.get('user')!
  await c.env.DB.prepare(
    'INSERT INTO enrollment_tokens (id, token, group_id, expires_at, used_at, created_by) VALUES (?, ?, ?, ?, NULL, ?)'
  )
    .bind(id, token, group.id, expiresAt, user.id)
    .run()

  await auditFromContext(c, 'ENROLLMENT_TOKEN_CREATED', 'GROUP', group.id, undefined, { token_id: id, expires_at: expiresAt })
  const serverUrl = new URL(c.req.url).origin
  const qrPayload = { server_url: serverUrl, enroll_token: token, group_id: group.id }
  return c.json(
    {
      id,
      token,
      group_id: group.id,
      expires_at: expiresAt,
      qr_payload: qrPayload,
      qr_svg: qrSvg(JSON.stringify(qrPayload)),
    },
    201
  )
})
