import { DurableObject } from 'cloudflare:workers'
import type { Env } from './types'

export class PushRelay extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname

    if (path === '/notify') {
      const message = await request.text()
      let delivered = 0
      for (const ws of this.ctx.getWebSockets()) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(message)
          delivered++
        }
      }
      console.log('push relay notify', { delivered })
      return Response.json({ delivered })
    }

    if (path === '/disconnect') {
      for (const ws of this.ctx.getWebSockets()) {
        ws.close(1000, 'device session ended')
      }
      return Response.json({ closed: true })
    }

    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket', { status: 426 })
    }

    const pair = new WebSocketPair()
    const [client, server] = Object.values(pair)
    this.ctx.acceptWebSocket(server)
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string, wasClean: boolean) {
    if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
      ws.close(code, reason)
    } else {
      ws.close()
    }
  }

  async webSocketError(_ws: WebSocket, error: unknown) {
    console.error('push relay socket error', error)
  }
}
