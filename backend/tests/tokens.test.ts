import { beforeAll, describe, expect, it } from 'vitest'
import { env } from 'cloudflare:test'
import { DEMO, authed, createGroup, enroll, login } from './helpers'

let adminToken: string
let operatorToken: string
let auditorToken: string
let groupId: string

beforeAll(async () => {
  adminToken = await login(DEMO.admin.email, DEMO.admin.password)
  operatorToken = await login(DEMO.operator.email, DEMO.operator.password)
  auditorToken = await login(DEMO.auditor.email, DEMO.auditor.password)
  groupId = (await createGroup(adminToken, 'Token Ops')).id
})

async function createToken(token = adminToken) {
  const res = await authed(token, '/api/enrollment-tokens', {
    method: 'POST',
    body: JSON.stringify({ group_id: groupId }),
  })
  expect(res.status).toBe(201)
  return (await res.json()) as { id: string; token: string }
}

describe('enrollment token management', () => {
  it('lists tokens with derived status but never the raw token', async () => {
    const active = await createToken()
    const used = await createToken()
    await enroll(used.token, 'uid-token-list')
    const expired = await createToken()
    await env.DB.prepare('UPDATE enrollment_tokens SET expires_at = ? WHERE id = ?')
      .bind('2020-01-01T00:00:00.000Z', expired.id)
      .run()

    const res = await authed(auditorToken, '/api/enrollment-tokens')
    expect(res.status).toBe(200)
    const data = (await res.json()) as { tokens: Array<Record<string, unknown>> }
    const byId = Object.fromEntries(data.tokens.map((token) => [token.id, token]))

    expect(byId[active.id].status).toBe('ACTIVE')
    expect(byId[used.id].status).toBe('USED')
    expect(byId[expired.id].status).toBe('EXPIRED')
    expect(byId[active.id].group_name).toBe('Token Ops')
    expect(byId[active.id].created_by_email).toBe(DEMO.admin.email)
    expect(data.tokens.every((token) => !('token' in token))).toBe(true)
  })

  it('revokes an unused token, blocks enrollment, and audits it', async () => {
    const token = await createToken()

    const res = await authed(operatorToken, `/api/enrollment-tokens/${token.id}`, { method: 'DELETE' })
    expect(res.status).toBe(200)

    const row = await env.DB.prepare('SELECT id FROM enrollment_tokens WHERE id = ?').bind(token.id).first()
    expect(row).toBeFalsy()

    const { res: enrollRes } = await enroll(token.token, 'uid-revoked-token')
    expect(enrollRes.status).toBe(401)

    const audit = await env.DB.prepare(
      "SELECT * FROM audit_logs WHERE action = 'ENROLLMENT_TOKEN_REVOKED' AND target_id = ?"
    )
      .bind(groupId)
      .first()
    expect(audit).toBeTruthy()
  })

  it('refuses to revoke a used token', async () => {
    const token = await createToken()
    await enroll(token.token, 'uid-used-revoke')

    const res = await authed(adminToken, `/api/enrollment-tokens/${token.id}`, { method: 'DELETE' })
    expect(res.status).toBe(409)

    const row = await env.DB.prepare('SELECT id FROM enrollment_tokens WHERE id = ?').bind(token.id).first()
    expect(row).toBeTruthy()
  })

  it('lets auditors list tokens but not revoke them', async () => {
    const token = await createToken()

    const revoke = await authed(auditorToken, `/api/enrollment-tokens/${token.id}`, { method: 'DELETE' })
    expect(revoke.status).toBe(403)

    const list = await authed(auditorToken, '/api/enrollment-tokens')
    expect(list.status).toBe(200)

    const row = await env.DB.prepare('SELECT id FROM enrollment_tokens WHERE id = ?').bind(token.id).first()
    expect(row).toBeTruthy()
  })

  it('returns 404 for unknown tokens', async () => {
    const res = await authed(adminToken, '/api/enrollment-tokens/does-not-exist', { method: 'DELETE' })
    expect(res.status).toBe(404)
  })
})
