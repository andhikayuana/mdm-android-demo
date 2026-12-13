import { beforeAll, describe, expect, it } from 'vitest'
import { env } from 'cloudflare:test'
import { DEMO, authed, createEnrollmentToken, createGroup, enroll, login, request } from './helpers'

let adminToken: string
let operatorToken: string
let groupId: string

beforeAll(async () => {
  adminToken = await login(DEMO.admin.email, DEMO.admin.password)
  operatorToken = await login(DEMO.operator.email, DEMO.operator.password)
  groupId = (await createGroup(adminToken, 'Hardening Group')).id
})

describe('rate limiting', () => {
  it('returns 429 and writes a RATE_LIMITED audit entry after repeated login failures', async () => {
    const statuses: number[] = []
    for (let i = 0; i < 12; i++) {
      const res = await request('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'nobody@demo.local', password: 'wrong' }),
      })
      statuses.push(res.status)
    }
    expect(statuses[0]).toBe(401)
    expect(statuses).toContain(429)

    const audit = await env.DB.prepare("SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'RATE_LIMITED'")
      .first<{ count: number }>()
    expect(audit!.count).toBeGreaterThan(0)
  })
})

describe('append-only audit log', () => {
  it('rejects updates and deletes at the database level', async () => {
    const row = await env.DB.prepare('SELECT id FROM audit_logs LIMIT 1').first<{ id: string }>()
    expect(row).toBeTruthy()

    await expect(
      env.DB.prepare("UPDATE audit_logs SET action = 'TAMPERED' WHERE id = ?").bind(row!.id).run()
    ).rejects.toThrow(/append-only/)
    await expect(env.DB.prepare('DELETE FROM audit_logs WHERE id = ?').bind(row!.id).run()).rejects.toThrow(
      /append-only/
    )
  })
})

describe('device token rotation', () => {
  it('rotates the token, invalidates the old one, and audits the change', async () => {
    const enrollToken = await createEnrollmentToken(adminToken, groupId)
    const enrolled = await enroll(enrollToken, 'uid-rotate')
    expect(enrolled.res.status).toBe(200)
    const oldToken = enrolled.data.device_token as string

    const rotate = await request('/api/devices/me/rotate-token', {
      method: 'POST',
      headers: { authorization: `Bearer ${oldToken}` },
    })
    expect(rotate.status).toBe(200)
    const rotated = (await rotate.json()) as { device_token: string }
    expect(rotated.device_token).not.toBe(oldToken)

    const stale = await request('/api/devices/me/sync', { headers: { authorization: `Bearer ${oldToken}` } })
    expect(stale.status).toBe(401)

    const fresh = await request('/api/devices/me/sync', {
      headers: { authorization: `Bearer ${rotated.device_token}` },
    })
    expect(fresh.status).toBe(200)

    const audit = await env.DB.prepare("SELECT * FROM audit_logs WHERE action = 'DEVICE_TOKEN_ROTATED' AND target_id = ?")
      .bind(enrolled.data.device_id)
      .first()
    expect(audit).toBeTruthy()
  })
})

describe('device revocation', () => {
  it('deletes a device and its commands, requires SUPER_ADMIN, and audits removal', async () => {
    const enrollToken = await createEnrollmentToken(adminToken, groupId)
    const enrolled = await enroll(enrollToken, 'uid-revoke')
    const deviceId = enrolled.data.device_id as string

    const queued = await authed(adminToken, `/api/devices/${deviceId}/commands`, {
      method: 'POST',
      body: JSON.stringify({ type: 'LOCK_NOW' }),
    })
    expect(queued.status).toBe(201)

    const denied = await authed(operatorToken, `/api/devices/${deviceId}`, { method: 'DELETE' })
    expect(denied.status).toBe(403)

    const removed = await authed(adminToken, `/api/devices/${deviceId}`, { method: 'DELETE' })
    expect(removed.status).toBe(200)

    const detail = await authed(adminToken, `/api/devices/${deviceId}`)
    expect(detail.status).toBe(404)

    const commands = await env.DB.prepare('SELECT COUNT(*) AS count FROM device_commands WHERE device_id = ?')
      .bind(deviceId)
      .first<{ count: number }>()
    expect(commands!.count).toBe(0)

    const audit = await env.DB.prepare("SELECT * FROM audit_logs WHERE action = 'DEVICE_REMOVED' AND target_id = ?")
      .bind(deviceId)
      .first()
    expect(audit).toBeTruthy()
  })
})
