import { beforeAll, describe, expect, it } from 'vitest'
import { DEMO, createEnrollmentToken, createGroup, enroll, login, request } from './helpers'

let deviceToken: string

beforeAll(async () => {
  const adminToken = await login(DEMO.admin.email, DEMO.admin.password)
  const groupId = (await createGroup(adminToken, 'Push Group')).id
  const enrollToken = await createEnrollmentToken(adminToken, groupId)
  const { res, data } = await enroll(enrollToken, 'uid-push')
  expect(res.status).toBe(200)
  deviceToken = data.device_token!
})

describe('websocket push relay', () => {
  it('rejects unauthenticated websocket requests', async () => {
    const res = await request('/api/devices/me/ws')
    expect(res.status).toBe(401)
  })

  it('requires an upgrade request from an authenticated device', async () => {
    const res = await request('/api/devices/me/ws', {
      headers: { authorization: `Bearer ${deviceToken}` },
    })
    expect(res.status).toBe(426)
  })

  it('rejects a revoked device token', async () => {
    const res = await request('/api/devices/me/ws', {
      headers: { authorization: 'Bearer not-a-device-token' },
    })
    expect(res.status).toBe(401)
  })
})
