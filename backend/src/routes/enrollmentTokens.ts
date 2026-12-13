import { Hono } from 'hono'
import { adminAuth, randomToken, requireRole } from '../auth'
import { auditFromContext } from '../audit'
import { qrSvg } from '../qr'
import { tokenCreateSchema } from '../schemas'
import type { AppEnv, GroupRow } from '../types'
import { newId, nowIso } from '../types'

export const enrollmentTokenRoutes = new Hono<AppEnv>()

enrollmentTokenRoutes.use('*', adminAuth)

interface TokenListRow {
  id: string
  group_id: string
  expires_at: string
  used_at: string | null
  created_by: string
  group_name: string
  created_by_email: string | null
}

enrollmentTokenRoutes.get('/', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT t.id, t.group_id, t.expires_at, t.used_at, t.created_by, g.name AS group_name, u.email AS created_by_email
     FROM enrollment_tokens t
     JOIN device_groups g ON g.id = t.group_id
     LEFT JOIN users u ON u.id = t.created_by
     ORDER BY t.expires_at DESC LIMIT 100`
  ).all<TokenListRow>()
  const now = nowIso()
  return c.json({
    tokens: results.map((row) => ({
      ...row,
      status: row.used_at ? 'USED' : row.expires_at <= now ? 'EXPIRED' : 'ACTIVE',
    })),
  })
})

enrollmentTokenRoutes.delete('/:id', requireRole('SUPER_ADMIN', 'OPERATOR'), async (c) => {
  const id = c.req.param('id')
  const token = await c.env.DB.prepare('SELECT id, group_id, expires_at, used_at FROM enrollment_tokens WHERE id = ?')
    .bind(id)
    .first<{ id: string; group_id: string; expires_at: string; used_at: string | null }>()
  if (!token) return c.json({ error: 'token not found' }, 404)
  if (token.used_at) return c.json({ error: 'token already used' }, 409)

  await c.env.DB.prepare('DELETE FROM enrollment_tokens WHERE id = ?').bind(id).run()
  await auditFromContext(c, 'ENROLLMENT_TOKEN_REVOKED', 'GROUP', token.group_id, undefined, {
    token_id: id,
    expires_at: token.expires_at,
  })
  return c.json({ revoked: true, id })
})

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
