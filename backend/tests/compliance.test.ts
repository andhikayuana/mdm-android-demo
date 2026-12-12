import { beforeAll, describe, expect, it } from 'vitest'
import { isPatchCompliant } from '../src/compliance'
import { DEMO, authed, createEnrollmentToken, createGroup, enroll, login, request } from './helpers'

let adminToken: string
let groupId: string

beforeAll(async () => {
  adminToken = await login(DEMO.admin.email, DEMO.admin.password)
  groupId = (await createGroup(adminToken, 'Compliance Group', { min_security_patch: '2026-01-01' })).id
})

describe('security patch compliance', () => {
  it('compares patch dates', () => {
    expect(isPatchCompliant('2026-01-01', '2026-01-01')).toBe(true)
    expect(isPatchCompliant('2026-03-05', '2026-01-01')).toBe(true)
    expect(isPatchCompliant('2025-12-31', '2026-01-01')).toBe(false)
    expect(isPatchCompliant('2026-01-05', '2026-01-01')).toBe(true)
    expect(isPatchCompliant('', '2026-01-01')).toBe(false)
    expect(isPatchCompliant(null, '2026-01-01')).toBe(false)
  })

  it('marks telemetry NON_COMPLIANT when patch is older than policy minimum', async () => {
    const enrollToken = await createEnrollmentToken(adminToken, groupId)
    const { data } = await enroll(enrollToken, 'uid-compliance-old', '2025-11-01')
    const res = await request('/api/devices/me/telemetry', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${data.device_token}` },
      body: JSON.stringify({
        os_version: '15',
        sdk_int: 35,
        security_patch: '2025-11-01',
        applied_policy_version: 1,
        policy_status: 'APPLIED',
      }),
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as { compliance_status: string }
    expect(body.compliance_status).toBe('NON_COMPLIANT')
  })

  it('marks telemetry COMPLIANT for a recent patch and exposes pending commands', async () => {
    const enrollToken = await createEnrollmentToken(adminToken, groupId)
    const { data } = await enroll(enrollToken, 'uid-compliance-new', '2026-06-05')

    await authed(adminToken, `/api/devices/${data.device_id}/commands`, {
      method: 'POST',
      body: JSON.stringify({ type: 'LOCK_NOW' }),
    })

    const sync = await request('/api/devices/me/sync', {
      headers: { authorization: `Bearer ${data.device_token}` },
    })
    const syncBody = (await sync.json()) as {
      group: { policy_version: number; policy: { min_security_patch: string } }
      commands: { id: string; type: string }[]
    }
    expect(syncBody.group.policy.min_security_patch).toBe('2026-01-01')
    expect(syncBody.commands.length).toBe(1)
    expect(syncBody.commands[0].type).toBe('LOCK_NOW')

    const telemetry = await request('/api/devices/me/telemetry', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${data.device_token}` },
      body: JSON.stringify({
        os_version: '15',
        sdk_int: 35,
        security_patch: '2026-06-05',
        applied_policy_version: syncBody.group.policy_version,
        policy_status: 'APPLIED',
      }),
    })
    const telemetryBody = (await telemetry.json()) as { compliance_status: string }
    expect(telemetryBody.compliance_status).toBe('COMPLIANT')

    const ack = await request(`/api/devices/me/commands/${syncBody.commands[0].id}/ack`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${data.device_token}` },
      body: JSON.stringify({ status: 'ACKED', result_message: 'locked' }),
    })
    expect(ack.status).toBe(200)

    const detail = await authed(adminToken, `/api/devices/${data.device_id}`)
    const detailBody = (await detail.json()) as { device: { compliance_status: string }; commands: { status: string }[] }
    expect(detailBody.device.compliance_status).toBe('COMPLIANT')
    expect(detailBody.commands[0].status).toBe('ACKED')
  })
})
