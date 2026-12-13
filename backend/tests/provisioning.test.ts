import { beforeAll, describe, expect, it } from 'vitest'
import { DEMO, authed, createGroup, enroll, login } from './helpers'

const CHECKSUM = 'A'.repeat(43)
let adminToken: string
let auditorToken: string
let groupId: string

beforeAll(async () => {
  adminToken = await login(DEMO.admin.email, DEMO.admin.password)
  auditorToken = await login(DEMO.auditor.email, DEMO.auditor.password)
  groupId = (await createGroup(adminToken, 'Provisioning Group')).id
})

async function createToken(token = adminToken) {
  const res = await authed(token, '/api/enrollment-tokens', {
    method: 'POST',
    body: JSON.stringify({ group_id: groupId }),
  })
  expect(res.status).toBe(201)
  return (await res.json()) as { id: string; token: string }
}

function requestBody(tokenId: string) {
  return JSON.stringify({
    token_id: tokenId,
    apk_url: 'https://mdm.example.com/downloads/dpc.apk',
    apk_sha256: CHECKSUM,
    signature_sha256: CHECKSUM,
  })
}

describe('provisioning QR', () => {
  it('builds setup-wizard extras with the token and checksums', async () => {
    const token = await createToken()
    const res = await authed(adminToken, '/api/provisioning/qr', {
      method: 'POST',
      body: requestBody(token.id),
    })
    expect(res.status).toBe(200)
    const data = (await res.json()) as {
      server_url: string
      qr_svg: string
      provisioning_payload: Record<string, unknown>
    }
    expect(data.server_url).toContain('http://localhost')
    expect(data.qr_svg).toContain('<svg')
    expect(data.provisioning_payload['android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_CHECKSUM']).toBe(CHECKSUM)
    expect(data.provisioning_payload['android.app.extra.PROVISIONING_DEVICE_ADMIN_PACKAGE_DOWNLOAD_LOCATION']).toBe(
      'https://mdm.example.com/downloads/dpc.apk'
    )
    const extras = data.provisioning_payload['android.app.extra.PROVISIONING_ADMIN_EXTRAS_BUNDLE'] as {
      enroll_token: string
    }
    expect(extras.enroll_token).toBe(token.token)
  })

  it('rejects non-HTTPS APK URLs and malformed checksums', async () => {
    const token = await createToken()
    const insecure = await authed(adminToken, '/api/provisioning/qr', {
      method: 'POST',
      body: JSON.stringify({
        token_id: token.id,
        apk_url: 'http://mdm.example.com/dpc.apk',
        apk_sha256: CHECKSUM,
        signature_sha256: CHECKSUM,
      }),
    })
    expect(insecure.status).toBe(400)

    const malformed = await authed(adminToken, '/api/provisioning/qr', {
      method: 'POST',
      body: JSON.stringify({
        token_id: token.id,
        apk_url: 'https://mdm.example.com/dpc.apk',
        apk_sha256: 'short',
        signature_sha256: CHECKSUM,
      }),
    })
    expect(malformed.status).toBe(400)
  })

  it('requires an operator/admin and refuses used tokens', async () => {
    const token = await createToken()
    const denied = await authed(auditorToken, '/api/provisioning/qr', {
      method: 'POST',
      body: requestBody(token.id),
    })
    expect(denied.status).toBe(403)

    await enroll(token.token, 'uid-provisioning-used')
    const used = await authed(adminToken, '/api/provisioning/qr', {
      method: 'POST',
      body: requestBody(token.id),
    })
    expect(used.status).toBe(409)
  })
})
