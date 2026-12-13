import type { Env } from './types'

export interface PushNotifier {
  notifyDevice(deviceId: string, payload: Record<string, unknown>): Promise<void>
  closeDevice(deviceId: string): Promise<void>
}

export const noopPushNotifier: PushNotifier = {
  async notifyDevice() {},
  async closeDevice() {},
}

export function createPushNotifier(env: Env): PushNotifier {
  const relay = env.PUSH
  if (!relay) return noopPushNotifier
  return {
    async notifyDevice(deviceId, payload) {
      await relay.get(relay.idFromName(deviceId)).fetch('https://push/notify', {
        method: 'POST',
        body: JSON.stringify(payload),
      })
    },
    async closeDevice(deviceId) {
      await relay.get(relay.idFromName(deviceId)).fetch('https://push/disconnect', { method: 'POST' })
    },
  }
}
