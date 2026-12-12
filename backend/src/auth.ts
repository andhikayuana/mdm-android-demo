import { sign, verify } from 'hono/jwt'
import { createMiddleware } from 'hono/factory'
import type { AppEnv, DeviceRow, Role, UserRow } from './types'
import { auditFromContext, writeAudit } from './audit'
import { nowIso } from './types'

const encoder = new TextEncoder()
const PBKDF2_ITERATIONS = 100_000

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

async function derive(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    256
  )
  return new Uint8Array(bits)
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const hash = await derive(password, salt, PBKDF2_ITERATIONS)
  return `pbkdf2$sha256$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, algo, iterationsRaw, saltRaw, hashRaw] = stored.split('$')
  if (scheme !== 'pbkdf2' || algo !== 'sha256' || !iterationsRaw || !saltRaw || !hashRaw) return false
  const expected = fromBase64(hashRaw)
  const actual = await derive(password, fromBase64(saltRaw), Number(iterationsRaw))
  if (actual.length !== expected.length) return false
  let diff = 0
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i]
  return diff === 0
}

export async function signAdminToken(user: UserRow, secret: string): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 8
  return sign({ sub: user.id, email: user.email, role: user.role, exp }, secret, 'HS256')
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value))
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

export function randomToken(bytes = 32): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function bearerToken(header: string | undefined): string | null {
  if (!header?.startsWith('Bearer ')) return null
  const token = header.slice(7).trim()
  return token.length > 0 ? token : null
}

export const adminAuth = createMiddleware<AppEnv>(async (c, next) => {
  const token = bearerToken(c.req.header('authorization'))
  if (!token) return c.json({ error: 'missing bearer token' }, 401)
  try {
    const payload = await verify(token, c.env.JWT_SECRET, 'HS256')
    if (!payload.sub) return c.json({ error: 'invalid token' }, 401)
    const user = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(payload.sub).first<UserRow>()
    if (!user) return c.json({ error: 'invalid token' }, 401)
    c.set('user', user)
    await next()
  } catch {
    return c.json({ error: 'invalid or expired token' }, 401)
  }
})

export function requireRole(...roles: Role[]) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const user = c.get('user')
    if (!user || !roles.includes(user.role)) {
      await writeAudit(c.env.DB, {
        actorType: 'ADMIN',
        actorId: user?.id ?? 'anonymous',
        action: 'ACCESS_DENIED',
        targetType: 'ENDPOINT',
        targetId: `${c.req.method} ${c.req.path}`,
        after: { role: user?.role ?? null, required: roles },
      })
      return c.json({ error: 'forbidden' }, 403)
    }
    await next()
  })
}

export const deviceAuth = createMiddleware<AppEnv>(async (c, next) => {
  const token = bearerToken(c.req.header('authorization'))
  if (!token) return c.json({ error: 'missing device token' }, 401)
  const hash = await sha256Hex(token)
  const device = await c.env.DB.prepare('SELECT * FROM devices WHERE device_token_hash = ?')
    .bind(hash)
    .first<DeviceRow>()
  if (!device) return c.json({ error: 'invalid device token' }, 401)
  c.set('device', device)
  await next()
})

export async function logLoginFailure(db: D1Database, email: string): Promise<void> {
  await writeAudit(db, {
    actorType: 'ADMIN',
    actorId: 'anonymous',
    action: 'LOGIN_FAILED',
    targetType: 'USER',
    targetId: email,
    after: { at: nowIso() },
  })
}
