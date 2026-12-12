import { env } from 'cloudflare:test'
import app from '../src/index'

export const DEMO = {
  admin: { email: 'admin@demo.local', password: 'admin123' },
  operator: { email: 'operator@demo.local', password: 'operator123' },
  auditor: { email: 'auditor@demo.local', password: 'auditor123' },
}

export function request(path: string, init: RequestInit = {}) {
  return app.request(path, init, env)
}

export async function login(email: string, password: string): Promise<string> {
  const res = await request('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  if (!res.ok) throw new Error(`login failed: ${res.status}`)
  return ((await res.json()) as { token: string }).token
}

export function authed(token: string, path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers)
  headers.set('content-type', 'application/json')
  headers.set('authorization', `Bearer ${token}`)
  return request(path, { ...init, headers })
}

export async function createGroup(token: string, name: string, policy: Record<string, unknown> = {}) {
  const res = await authed(token, '/api/groups', {
    method: 'POST',
    body: JSON.stringify({ name, description: 'test group', policy }),
  })
  if (!res.ok) throw new Error(`create group failed: ${res.status} ${await res.text()}`)
  return ((await res.json()) as { group: { id: string; policy_version: number } }).group
}

export async function createEnrollmentToken(token: string, groupId: string) {
  const res = await authed(token, '/api/enrollment-tokens', {
    method: 'POST',
    body: JSON.stringify({ group_id: groupId }),
  })
  if (!res.ok) throw new Error(`create token failed: ${res.status} ${await res.text()}`)
  return ((await res.json()) as { token: string; id: string }).token
}

export async function enroll(enrollToken: string, deviceUid = `uid-${crypto.randomUUID()}`, securityPatch = '2026-02-01') {
  const res = await request('/api/devices/enroll', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      enroll_token: enrollToken,
      device_uid: deviceUid,
      model: 'Pixel Test',
      manufacturer: 'Google',
      os_version: '15',
      sdk_int: 35,
      security_patch: securityPatch,
    }),
  })
  return { res, data: (await res.json()) as { device_id?: string; device_token?: string; error?: string } }
}
