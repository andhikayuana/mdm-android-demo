import { Hono } from 'hono'
import { loginPage, dashboardPage } from './ui'
import { authRoutes } from './routes/auth'
import { groupRoutes } from './routes/groups'
import { enrollmentTokenRoutes } from './routes/enrollmentTokens'
import { deviceAdminRoutes } from './routes/devices'
import { deviceRoutes } from './routes/deviceApi'
import { auditRoutes } from './routes/audit'
import { userRoutes } from './routes/users'
import { provisioningRoutes } from './routes/provisioning'
import type { AppEnv } from './types'

export { PushRelay } from './pushRelay'

const app = new Hono<AppEnv>()

app.get('/', (c) => c.html(loginPage()))
app.get('/ui', (c) => c.html(dashboardPage()))
app.get('/health', (c) => c.json({ ok: true }))

app.get('/downloads/dpc.apk', async (c) => {
  const object = await c.env.ARTIFACTS?.get('dpc.apk')
  if (!object) return c.json({ error: 'APK not uploaded' }, 404)
  return new Response(object.body, {
    headers: {
      'content-type': 'application/vnd.android.package-archive',
      'content-length': String(object.size),
      'cache-control': 'no-store',
    },
  })
})

app.route('/api/auth', authRoutes)
app.route('/api/groups', groupRoutes)
app.route('/api/enrollment-tokens', enrollmentTokenRoutes)
app.route('/api/devices', deviceAdminRoutes)
app.route('/api/audit-logs', auditRoutes)
app.route('/api/users', userRoutes)
app.route('/api/provisioning', provisioningRoutes)
app.route('/api/devices', deviceRoutes)

export default app
