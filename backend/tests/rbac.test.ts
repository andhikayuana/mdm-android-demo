import { beforeAll, describe, expect, it } from 'vitest'
import { DEMO, authed, createGroup, login } from './helpers'

let adminToken: string
let auditorToken: string
let groupId: string

beforeAll(async () => {
  adminToken = await login(DEMO.admin.email, DEMO.admin.password)
  auditorToken = await login(DEMO.auditor.email, DEMO.auditor.password)
  groupId = (await createGroup(adminToken, 'RBAC Group')).id
})

describe('RBAC enforcement', () => {
  it('denies AUDITOR policy updates and logs ACCESS_DENIED', async () => {
    const res = await authed(auditorToken, `/api/groups/${groupId}/policy`, {
      method: 'PUT',
      body: JSON.stringify({ policy: { camera_disabled: true } }),
    })
    expect(res.status).toBe(403)

    const logs = await authed(auditorToken, '/api/audit-logs?action=ACCESS_DENIED')
    const items = ((await logs.json()) as { items: { actor_id: string; after_json: any }[] }).items
    expect(items.length).toBeGreaterThanOrEqual(1)
    expect(items[0].actor_id).toBe('u-auditor')
  })

  it('denies AUDITOR enrollment tokens and remote commands', async () => {
    const tokenRes = await authed(auditorToken, '/api/enrollment-tokens', {
      method: 'POST',
      body: JSON.stringify({ group_id: groupId }),
    })
    expect(tokenRes.status).toBe(403)

    const commandRes = await authed(auditorToken, '/api/devices/some-device/commands', {
      method: 'POST',
      body: JSON.stringify({ type: 'LOCK_NOW' }),
    })
    expect(commandRes.status).toBe(403)

    const logs = await authed(auditorToken, '/api/audit-logs?action=ACCESS_DENIED')
    const items = ((await logs.json()) as { items: { target_id: string }[] }).items
    expect(items.some((i) => i.target_id === 'POST /api/devices/some-device/commands')).toBe(true)
  })

  it('allows AUDITOR to read devices, groups and audit logs', async () => {
    expect((await authed(auditorToken, '/api/devices')).status).toBe(200)
    expect((await authed(auditorToken, '/api/groups')).status).toBe(200)
    expect((await authed(auditorToken, '/api/audit-logs')).status).toBe(200)
  })

  it('restricts user management to SUPER_ADMIN', async () => {
    expect((await authed(auditorToken, '/api/users')).status).toBe(403)
    expect((await authed(adminToken, '/api/users')).status).toBe(200)
  })
})
