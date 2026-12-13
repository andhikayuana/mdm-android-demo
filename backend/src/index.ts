import { Hono } from 'hono'
import { loginPage, dashboardPage } from './ui'
import { authRoutes } from './routes/auth'
import { groupRoutes } from './routes/groups'
import { enrollmentTokenRoutes } from './routes/enrollmentTokens'
import { deviceAdminRoutes } from './routes/devices'
import { deviceRoutes } from './routes/deviceApi'
import { auditRoutes } from './routes/audit'
import { userRoutes } from './routes/users'
import type { AppEnv } from './types'

export { PushRelay } from './pushRelay'

const app = new Hono<AppEnv>()

app.get('/', (c) => c.html(loginPage()))
app.get('/ui', (c) => c.html(dashboardPage()))
app.get('/health', (c) => c.json({ ok: true }))

app.route('/api/auth', authRoutes)
app.route('/api/groups', groupRoutes)
app.route('/api/enrollment-tokens', enrollmentTokenRoutes)
app.route('/api/devices', deviceAdminRoutes)
app.route('/api/audit-logs', auditRoutes)
app.route('/api/users', userRoutes)
app.route('/api/devices', deviceRoutes)

export default app
