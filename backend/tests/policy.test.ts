import { beforeAll, describe, expect, it } from 'vitest'
import { DEMO, authed, createGroup, login } from './helpers'

let operatorToken: string
let groupId: string

beforeAll(async () => {
  operatorToken = await login(DEMO.operator.email, DEMO.operator.password)
  groupId = (await createGroup(operatorToken, 'Policy Group')).id
})

describe('policy updates', () => {
  it('increments policy_version and writes before/after audit snapshots', async () => {
    const update = await authed(operatorToken, `/api/groups/${groupId}/policy`, {
      method: 'PUT',
      body: JSON.stringify({ policy: { camera_disabled: true } }),
    })
    expect(update.status).toBe(200)
    const body = (await update.json()) as { group: { policy_version: number; policy: { camera_disabled: boolean } } }
    expect(body.group.policy_version).toBe(2)
    expect(body.group.policy.camera_disabled).toBe(true)

    const second = await authed(operatorToken, `/api/groups/${groupId}/policy`, {
      method: 'PUT',
      body: JSON.stringify({ policy: { camera_disabled: false, disallow_factory_reset: true } }),
    })
    expect(second.status).toBe(200)
    expect(((await second.json()) as { group: { policy_version: number } }).group.policy_version).toBe(3)

    const logs = await authed(operatorToken, '/api/audit-logs?action=POLICY_UPDATED')
    const items = ((await logs.json()) as {
      items: { target_id: string; before_json: any; after_json: any }[]
    }).items.filter((item) => item.target_id === groupId)
    expect(items.length).toBe(2)

    const latest = items[0]
    expect(latest.before_json.policy_version).toBe(2)
    expect(latest.after_json.policy_version).toBe(3)
    expect(latest.before_json.policy.camera_disabled).toBe(true)
    expect(latest.after_json.policy.disallow_factory_reset).toBe(true)
  })

  it('rejects an invalid policy payload', async () => {
    const res = await authed(operatorToken, `/api/groups/${groupId}/policy`, {
      method: 'PUT',
      body: JSON.stringify({ policy: { min_security_patch: '01-01-2026' } }),
    })
    expect(res.status).toBe(400)
  })
})
