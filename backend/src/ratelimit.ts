import type { Context } from 'hono'
import { writeAudit } from './audit'
import type { AppEnv } from './types'

export async function checkRateLimit(
  c: Context<AppEnv>,
  bucket: string,
  limit: number,
  windowSeconds: number
): Promise<Response | null> {
  const ip =
    c.req.header('cf-connecting-ip') ??
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ??
    'local'
  const windowStart = Math.floor(Date.now() / (windowSeconds * 1000))
  const key = `${bucket}:${ip}:${windowStart}`
  const row = await c.env.DB.prepare(
    `INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, 1)
     ON CONFLICT(key) DO UPDATE SET count = count + 1
     RETURNING count`
  )
    .bind(key, windowStart)
    .first<{ count: number }>()

  if ((row?.count ?? 0) <= limit) return null

  await writeAudit(c.env.DB, {
    actorType: 'ADMIN',
    actorId: 'anonymous',
    action: 'RATE_LIMITED',
    targetType: bucket.toUpperCase(),
    targetId: ip,
    after: { bucket, window_start: windowStart, limit },
  })
  return c.json({ error: 'too many requests' }, 429)
}
