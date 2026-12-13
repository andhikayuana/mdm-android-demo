import { Hono } from 'hono'
import { checkRateLimit } from '../ratelimit'
import { loginSchema } from '../schemas'
import { logLoginFailure, signAdminToken, verifyPassword } from '../auth'
import type { AppEnv, UserRow } from '../types'

export const authRoutes = new Hono<AppEnv>()

authRoutes.post('/login', async (c) => {
  const limited = await checkRateLimit(c, 'login', 10, 60)
  if (limited) return limited

  const body = loginSchema.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'email and password required' }, 400)
  const user = await c.env.DB.prepare('SELECT * FROM users WHERE email = ?')
    .bind(body.data.email)
    .first<UserRow>()
  if (!user || !(await verifyPassword(body.data.password, user.password_hash))) {
    await logLoginFailure(c.env.DB, body.data.email)
    return c.json({ error: 'invalid credentials' }, 401)
  }
  const token = await signAdminToken(user, c.env.JWT_SECRET)
  return c.json({ token, user: { id: user.id, email: user.email, role: user.role } })
})
