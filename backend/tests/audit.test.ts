import { beforeAll, describe, expect, it } from 'vitest'
import { DEMO, authed, createEnrollmentToken, createGroup, login } from './helpers'

let adminToken: string
let groupId: string

beforeAll(async () => {
  adminToken = await login(DEMO.admin.email, DEMO.admin.password)
  groupId = (await createGroup(adminToken, 'Audit Group')).id
  for (let i = 0; i < 3; i++) await createEnrollmentToken(adminToken, groupId)
})

describe('audit log queries', () => {
  it('filters by action and paginates without duplicates', async () => {
    const first = await authed(adminToken, '/api/audit-logs?action=ENROLLMENT_TOKEN_CREATED&limit=2&offset=0')
    expect(first.status).toBe(200)
    const page1 = (await first.json()) as { total: number; limit: number; items: { id: string; action: string }[] }
    expect(page1.limit).toBe(2)
    expect(page1.total).toBeGreaterThanOrEqual(3)
    expect(page1.items).toHaveLength(2)
    expect(page1.items.every((row) => row.action === 'ENROLLMENT_TOKEN_CREATED')).toBe(true)

    const second = await authed(adminToken, '/api/audit-logs?action=ENROLLMENT_TOKEN_CREATED&limit=2&offset=2')
    const page2 = (await second.json()) as { items: { id: string }[] }
    const ids = new Set([...page1.items, ...page2.items].map((row) => row.id))
    expect(ids.size).toBeGreaterThanOrEqual(3)
  })

  it('lets auditors read the audit log but not write policies', async () => {
    const auditorToken = await login(DEMO.auditor.email, DEMO.auditor.password)
    const read = await authed(auditorToken, '/api/audit-logs?limit=1')
    expect(read.status).toBe(200)

    const write = await authed(auditorToken, `/api/groups/${groupId}/policy`, {
      method: 'PUT',
      body: JSON.stringify({ policy: { camera_disabled: true } }),
    })
    expect(write.status).toBe(403)
  })
})
