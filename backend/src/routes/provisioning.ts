import { Hono } from 'hono'
import { z } from 'zod'
import { adminAuth, requireRole } from '../auth'
import { auditFromContext } from '../audit'
import { qrSvg } from '../qr'
import type { AppEnv } from '../types'
import { nowIso } from '../types'

export const provisioningRoutes = new Hono<AppEnv>()

const checksum = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'expected base64url SHA-256')
const provisioningSchema = z.object({
  token_id: z.string().min(1),
  apk_url: z.string().url().refine((value) => value.startsWith('https://'), 'APK URL must use HTTPS'),
  apk_sha256: checksum,
  signature_sha256: checksum,
})

provisioningRoutes.use('*', adminAuth)

provisioningRoutes.post('/qr', requireRole('SUPER_ADMIN', 'OPERATOR'), async (c) => {
  const body = provisioningSchema.safeParse(await c.req.json().catch(() => null))
  if (!body.success) return c.json({ error: 'invalid provisioning request', issues: body.error.issues }, 400)

  const token = await c.env.DB.prepare(
    'SELECT id, token, group_id, expires_at, used_at FROM enrollment_tokens WHERE id = ?'
  )
    .bind(body.data.token_id)
    .first<{ id: string; token: string; group_id: string; expires_at: string; used_at: string | null }>()
  if (!token) return c.json({ error: 'token not found' }, 404)
  if (token.used_at) return c.json({ error: 'token already used' }, 409)
  if (token.expires_at <= nowIso()) return c.json({ error: 'token expired' }, 400)

  const serverUrl = new URL(c.req.url).origin
  const payload = {
    'android.app.extra.PROVISIONING_DEVICE_ADMIN_COMPONENT_NAME':
      'com.example.mdmpoc/.admin.MyDeviceAdminReceiver',
    'android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_DOWNLOAD_LOCATION': body.data.apk_url,
    'android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_CHECKSUM': body.data.apk_sha256,
    'android.app.extra.PROVISIONING_DEVICE_ADMIN_SIGNATURE_CHECKSUM': body.data.signature_sha256,
    'android.app.extra.PROVISIONING_ADMIN_EXTRAS_BUNDLE': {
      server_url: serverUrl,
      enroll_token: token.token,
    },
  }

  await auditFromContext(c, 'PROVISIONING_QR_CREATED', 'GROUP', token.group_id, undefined, {
    token_id: token.id,
    apk_url: body.data.apk_url,
  })

  return c.json({
    server_url: serverUrl,
    group_id: token.group_id,
    provisioning_payload: payload,
    qr_svg: qrSvg(JSON.stringify(payload)),
  })
})
