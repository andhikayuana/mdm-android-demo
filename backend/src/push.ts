export interface PushNotifier {
  notifyDevice(deviceId: string, payload: Record<string, unknown>): Promise<void>
}

export const noopPushNotifier: PushNotifier = {
  async notifyDevice() {},
}
