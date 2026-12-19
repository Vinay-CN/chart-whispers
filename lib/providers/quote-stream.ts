import { acceptQuote, marketOpen, type Calendar } from '../core'
import type { AngelOneProvider } from './angel-one-provider'
import type { PriceQuote } from './types'

const endpoint = 'wss://smartapisocket.angelone.in/smart-stream'
type Listener = (quote: PriceQuote) => void

export function decodeQuotePacket(data: ArrayBuffer) {
  if (data.byteLength < 51) return null
  const bytes = new DataView(data)
  if (bytes.getUint8(0) !== 1 || bytes.getUint8(1) !== 1) return null
  const token = new TextDecoder().decode(new Uint8Array(data, 2, 25)).split('\0')[0]
  const timestamp = Number(bytes.getBigInt64(35, true))
  const paise = Number(bytes.getBigInt64(43, true))
  if (!/^\d+$/.test(token) || !Number.isSafeInteger(timestamp) || !Number.isSafeInteger(paise) || paise <= 0) return null
  return { token, quote: { price: paise / 100, timestamp, quote_time_source: 'exchange' as const } }
}

export class QuoteStream {
  private socket?: WebSocket
  private connecting = false
  private listeners = new Map<string, Set<Listener>>()
  private heartbeat?: ReturnType<typeof setInterval>
  private retry?: ReturnType<typeof setTimeout>
  private nextTry = 0
  connected = false

  constructor(private readonly provider: AngelOneProvider, private readonly calendar: Calendar) {}

  subscribe(symbol: string, listener: Listener) {
    const token = this.provider.tokenFor(symbol)
    if (!token) return () => {}
    let group = this.listeners.get(token)
    if (!group) {
      group = new Set()
      this.listeners.set(token, group)
      this.send(1, [token])
    }
    group.add(listener)
    void this.open()
    return () => {
      group.delete(listener)
      if (!group.size) {
        this.listeners.delete(token)
        this.send(0, [token])
      }
      if (!this.listeners.size) this.stop()
    }
  }

  private send(action: 0 | 1, tokens: string[]) {
    if (this.socket?.readyState !== WebSocket.OPEN || !tokens.length) return
    this.socket.send(JSON.stringify({ action, params: { mode: 1, tokenList: [{ exchangeType: 1, tokens }] } }))
  }

  private stop() {
    clearInterval(this.heartbeat)
    clearTimeout(this.retry)
    this.retry = undefined
    this.connected = false
    const socket = this.socket
    this.socket = undefined
    socket?.close()
  }

  private async open() {
    if (this.socket || this.connecting || !this.listeners.size || !marketOpen(Date.now(), this.calendar)) return
    if (Date.now() < this.nextTry) {
      this.retry ??= setTimeout(() => { this.retry = undefined; void this.open() }, this.nextTry - Date.now())
      this.retry.unref?.()
      return
    }
    this.connecting = true
    try {
      const headers = await this.provider.streamCredentials()
      if (!this.listeners.size) return
      // The Node WebSocket accepts Undici's handshake options. This module runs only on the server.
      const NodeSocket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string> }) => WebSocket
      const socket = new NodeSocket(endpoint, { headers })
      this.socket = socket
      socket.binaryType = 'arraybuffer'
      const reconnect = () => {
        if (this.socket !== socket) return
        this.stop()
        this.nextTry = Date.now() + 20_000
        void this.open()
      }
      const handshake = setTimeout(reconnect, 7000)
      handshake.unref?.()
      socket.addEventListener('open', () => {
        clearTimeout(handshake)
        if (this.socket !== socket) return
        this.connected = true
        let lastResponse = Date.now()
        this.send(1, [...this.listeners.keys()])
        this.heartbeat = setInterval(() => {
          if (!marketOpen(Date.now(), this.calendar)) this.stop()
          else if (Date.now() - lastResponse > 30_000) reconnect()
          else if (socket.readyState === WebSocket.OPEN) socket.send('ping')
        }, 10_000)
        this.heartbeat.unref?.()
        socket.addEventListener('message', () => { lastResponse = Date.now() })
      }, { once: true })
      socket.addEventListener('message', event => {
        if (this.socket !== socket || !(event.data instanceof ArrayBuffer)) return
        const entry = decodeQuotePacket(event.data)
        if (!entry || !acceptQuote({ price: entry.quote.price, exchangeAt: entry.quote.timestamp,
          fetchedAt: Date.now() }, Date.now(), undefined, this.calendar)) return
        for (const listener of this.listeners.get(entry.token) ?? []) listener(entry.quote)
      })
      for (const type of ['error', 'close']) socket.addEventListener(type, () => {
        clearTimeout(handshake)
        reconnect()
      }, { once: true })
    } catch {
      this.nextTry = Date.now() + 30_000
    } finally {
      this.connecting = false
      if (!this.socket && this.listeners.size && this.nextTry) void this.open()
    }
  }
}
