import { createHmac } from 'node:crypto'
import { sessionDate } from '../core'

export type Credentials = { key: string; client: string; pin: string; secret: string }
export type Runtime = {
  http: typeof fetch
  now: () => number
  sleep: (ms: number) => Promise<void>
}
export const runtime: Runtime = {
  http: (...args) => fetch(...args), now: Date.now,
  sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
}

const host = 'https://apiconnect.angelone.in'
const paths = {
  login: '/rest/auth/angelbroking/user/v1/loginByPassword',
  quote: '/rest/secure/angelbroking/market/v1/quote/',
  candles: '/rest/secure/angelbroking/historical/v1/getCandleData',
}
type Endpoint = keyof typeof paths
// Even spacing also keeps requests below the documented minute and hour quotas.
const spacing = { login: 1050, quote: 1050, candles: 1850 }
const expired = new Set(['AG8001', 'AG8002', 'AG8003', 'AB1010', 'AB1011'])

export function totp(secret: string, at: number) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const encoded = secret.trim().toUpperCase().replace(/=+$/, '')
  if (!/^[A-Z2-7]+$/.test(encoded)) throw new Error('Invalid ANGEL_TOTP_SECRET format')
  const bytes: number[] = []
  let bits = 0
  let value = 0
  for (const char of encoded) {
    value = (value << 5) | alphabet.indexOf(char)
    bits += 5
    if (bits >= 8) {
      bits -= 8
      bytes.push((value >> bits) & 255)
    }
  }
  if (bytes.length === 0) throw new Error('Invalid ANGEL_TOTP_SECRET format')
  const counter = Buffer.alloc(8)
  counter.writeUInt32BE(Math.floor(at / 30_000), 4)
  const digest = createHmac('sha1', Buffer.from(bytes)).update(counter).digest()
  const offset = digest[19] & 15
  return ((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).toString().padStart(6, '0')
}

class SessionExpired extends Error {
  constructor() {
    super('SmartAPI session expired')
  }
}

export class SmartApi {
  private session?: { token: string; date: string }
  private loginPending?: Promise<string>
  private readonly pending: Partial<Record<Endpoint, Promise<void>>> = {}
  private readonly next: Partial<Record<Endpoint, number>> = {}

  constructor(private readonly credentials: Credentials, private readonly env: Runtime) {}

  private async request<T>(endpoint: Endpoint, input: object | (() => object), jwt?: string): Promise<T> {
    const gate = (this.pending[endpoint] ?? Promise.resolve()).then(async () => {
      const delay = (this.next[endpoint] ?? 0) - this.env.now()
      if (delay > 0) await this.env.sleep(delay)
      this.next[endpoint] = this.env.now() + spacing[endpoint]
    })
    this.pending[endpoint] = gate.catch(() => undefined)
    await gate
    const body = typeof input === 'function' ? input() : input
    let res: Response
    try {
      res = await this.env.http(host + paths[endpoint], {
        method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(20_000),
        headers: {
          Accept: 'application/json', 'Content-Type': 'application/json',
          'X-UserType': 'USER', 'X-SourceID': 'WEB', 'X-PrivateKey': this.credentials.key,
          'X-ClientLocalIP': '127.0.0.1', 'X-ClientPublicIP': '127.0.0.1',
          'X-MACAddress': '00:00:00:00:00:00', ...(jwt ? { Authorization: 'Bearer ' + jwt } : {}),
        },
        body: JSON.stringify(body),
      })
    } catch {
      throw new Error('SmartAPI ' + endpoint + ' request failed')
    }
    if (res.status === 401 && jwt) throw new SessionExpired()
    if (!res.ok) throw new Error('SmartAPI ' + endpoint + ' HTTP ' + res.status)
    const payload = await res.json().catch(() => null)
    if (payload?.status !== true) {
      if (jwt && expired.has(payload?.errorcode ?? payload?.errorCode)) throw new SessionExpired()
      throw new Error('SmartAPI ' + endpoint + ' rejected the request')
    }
    return payload.data as T
  }

  private authenticate() {
    if (this.session?.date === sessionDate(this.env.now())) return Promise.resolve(this.session.token)
    this.loginPending ??= this.request<{ jwtToken?: string }>('login', () => ({
      clientcode: this.credentials.client, password: this.credentials.pin,
      totp: totp(this.credentials.secret, this.env.now()),
    })).then(data => {
      if (typeof data?.jwtToken !== 'string' || !data.jwtToken) throw new Error('SmartAPI login returned no session')
      this.session = { token: data.jwtToken, date: sessionDate(this.env.now()) }
      return data.jwtToken
    }).finally(() => { this.loginPending = undefined })
    return this.loginPending
  }

  async get<T>(endpoint: 'quote' | 'candles', body: object): Promise<T> {
    const jwt = await this.authenticate()
    try {
      return await this.request<T>(endpoint, body, jwt)
    } catch (error) {
      if (!(error instanceof SessionExpired)) throw error
      if (this.session?.token === jwt) this.session = undefined
      return this.request<T>(endpoint, body, await this.authenticate())
    }
  }
}
