import { beforeAll, describe, expect, it } from 'vitest'
import { env } from 'cloudflare:test'
import { DEMO, authed, createEnrollmentToken, createGroup, enroll, login, request } from './helpers'

let adminToken: string
let groupId: string

beforeAll(async () => {
  adminToken = await login(DEMO.admin.email, DEMO.admin.password)
  groupId = (await createGroup(adminToken, 'Enrollment Group')).id
})

describe('device enrollment', () => {
  it('returns a QR SVG alongside the token payload', async () => {
    const res = await authed(adminToken, '/api/enrollment-tokens', {
      method: 'POST',
      body: JSON.stringify({ group_id: groupId }),
    })
    expect(res.status).toBe(201)
    const data = (await res.json()) as { token: string; qr_payload: { enroll_token: string }; qr_svg: string }
    expect(data.qr_payload.enroll_token).toBe(data.token)
    expect(data.qr_svg).toContain('<svg')
    expect(data.qr_svg).toContain('</svg>')
  })

  it('enrolls with a valid token and stores a hashed device token', async () => {
    const enrollToken = await createEnrollmentToken(adminToken, groupId)
    const { res, data } = await enroll(enrollToken, 'uid-valid')

    expect(res.status).toBe(200)
    expect(data.device_token).toMatch(/^[0-9a-f]{64}$/)
    expect(data.device_id).toBeTruthy()

    const device = await env.DB.prepare('SELECT * FROM devices WHERE device_uid = ?').bind('uid-valid').first<{
      device_token_hash: string
      policy_status: string
      applied_policy_version: number
    }>()
    expect(device).toBeTruthy()
    expect(device!.device_token_hash).not.toBe(data.device_token)
    expect(device!.device_token_hash).toMatch(/^[0-9a-f]{64}$/)
    expect(device!.policy_status).toBe('PENDING')
    expect(device!.applied_policy_version).toBe(0)

    const tokenRow = await env.DB.prepare('SELECT used_at FROM enrollment_tokens WHERE token = ?')
      .bind(enrollToken)
      .first<{ used_at: string | null }>()
    expect(tokenRow!.used_at).toBeTruthy()

    const audit = await env.DB.prepare("SELECT * FROM audit_logs WHERE action = 'DEVICE_ENROLLED' AND target_id = ?")
      .bind(data.device_id)
      .first()
    expect(audit).toBeTruthy()
  })

  it('rejects an expired token', async () => {
    const enrollToken = await createEnrollmentToken(adminToken, groupId)
    await env.DB.prepare('UPDATE enrollment_tokens SET expires_at = ? WHERE token = ?')
      .bind('2020-01-01T00:00:00.000Z', enrollToken)
      .run()

    const { res, data } = await enroll(enrollToken, 'uid-expired')
    expect(res.status).toBe(401)
    expect(data.error).toContain('expired')
  })

  it('rejects a reused token', async () => {
    const enrollToken = await createEnrollmentToken(adminToken, groupId)
    const first = await enroll(enrollToken, 'uid-reused')
    expect(first.res.status).toBe(200)

    const second = await enroll(enrollToken, 'uid-reused-other')
    expect(second.res.status).toBe(401)
    expect(second.data.error).toContain('already used')

    const count = await env.DB.prepare('SELECT COUNT(*) AS count FROM devices WHERE device_uid = ?')
      .bind('uid-reused-other')
      .first<{ count: number }>()
    expect(count!.count).toBe(0)
  })

  it('rejects an unknown token', async () => {
    const res = await request('/api/devices/enroll', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ enroll_token: 'nope', device_uid: 'uid-unknown' }),
    })
    expect(res.status).toBe(401)
  })
})
