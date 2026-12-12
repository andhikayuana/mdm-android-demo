import { Hono } from 'hono'
import { adminAuth, requireRole } from '../auth'
import { auditFromContext } from '../audit'
import { roleSchema } from '../schemas'
import type { AppEnv, Role, UserRow } from '../types'

export const userRoutes = new Hono<AppEnv>()

userRoutes.use('*', adminAuth)

userRoutes.get('/', requireRole('SUPER_ADMIN'), async (c) => {
  const { results } = await c.env.DB.prepare('SELECT id, email, role, created_at FROM users ORDER BY email')
    .all<Omit<UserRow, 'password_hash'>>()
  return c.json({ users: results })
})

userRoutes.put('/:id/role', requireRole('SUPER_ADMIN'), async (c) => {
  const user = await c.env.DB.prepare('SELECT id, email, role, created_at FROM users WHERE id = ?')
    .bind(c.req.param('id'))
    .first<Omit<UserRow, 'password_hash'>>()
  if (!user) return c.json({ error: 'user not found' }, 404)

  const body = roleSchema.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'invalid role' }, 400)

  await c.env.DB.prepare('UPDATE users SET role = ? WHERE id = ?').bind(body.data.role, user.id).run()
  await auditFromContext(c, 'USER_ROLE_CHANGED', 'USER', user.id, { role: user.role }, { role: body.data.role as Role })
  return c.json({ user: { ...user, role: body.data.role } })
})
