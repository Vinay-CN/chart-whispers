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
  search: '/rest/secure/angelbroking/order/v1/searchScrip',
  quote: '/rest/secure/angelbroking/market/v1/quote/',
  candles: '/rest/secure/angelbroking/historical/v1/getCandleData',
}
type Endpoint = keyof typeof paths
// Even spacing also keeps requests below the documented minute and hour quotas.
const spacing = { login: 1050, search: 1050, quote: 1050, candles: 1850 }
const expired = new Set(['AG8001', 'AG8002', 'AG8003', 'AB1010', 'AB1011'])

export function totp(secret: string, at: number) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const encoded = secret.trim().toUpperCase().replace(/\s+/g, '').replace(/=+$/, '')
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

type BrokerSession = { token: string; feed?: string; date: string; expires: number }
class RateLimited extends Error {
  constructor(readonly delay: number) { super('SmartAPI rate limited') }
}
function authRejection(code: unknown, message: unknown) {
  const detail = typeof message === 'string' ? message : ''
  if (code === 'AB1004') return 'SmartAPI login returned a broker-side error (AB1004)'
  if (code === 'AB1000' || code === 'AB1002') return 'SmartAPI login rejected the account credentials'
  if (/invalid totp|totp.*(invalid|expired)/i.test(detail)) return 'SmartAPI login rejected the TOTP'
  if (/static ip|ip.*not (match|whitelist|register|allowed)/i.test(detail)) return 'SmartAPI login rejected the network IP'
  if (/invalid.*(client|password|pin)|incorrect.*pin/i.test(detail)) return 'SmartAPI login rejected the account credentials'
  if (/invalid.*api key|api key.*invalid/i.test(detail)) return 'SmartAPI login rejected the API key'
  return 'SmartAPI login rejected the request'
}
function expiryFromToken(token: string) {
  try {
    const exp: unknown = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).exp
    return typeof exp === 'number' && Number.isFinite(exp) ? exp * 1000 - 10_000 : Infinity
  } catch { return Infinity }
}

export class SmartApi {
  private session?: BrokerSession
  private loginPending?: Promise<BrokerSession>
  private loginFailure?: { error: Error; until: number }
  private readonly pending: Partial<Record<Endpoint, Promise<void>>> = {}
  private readonly next: Partial<Record<Endpoint, number>> = {}

  constructor(private readonly credentials: Credentials, private readonly env: Runtime) {}

  private async requestOnce<T>(endpoint: Endpoint, input: object | (() => object), jwt?: string): Promise<T> {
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
    const payload = await res.text().catch(() => '')
    let json
    try { json = JSON.parse(payload) } catch {}
    const code = json?.errorcode ?? json?.errorCode
    const detail = typeof json?.message === 'string' ? json.message : payload
    if (res.status === 429 || ((res.status === 403 || json?.status === false) && /rate limit|too many requests|exceeding.*rate/i.test(detail))) {
      const retry = res.headers.get('retry-after')
      const ms = retry ? (/^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - this.env.now()) : 0
      throw new RateLimited(Number.isFinite(ms) ? Math.max(0, ms) : 0)
    }
    if (jwt && expired.has(code)) throw new SessionExpired()
    if (endpoint === 'login' && (!res.ok || json?.status !== true)) throw new Error(authRejection(code, detail))
    if (!res.ok) throw new Error('SmartAPI ' + endpoint + ' HTTP ' + res.status)
    if (endpoint === 'search' && json?.status === false && /no (?:data|records|scrips|results) found/i.test(detail)) return json.data as T
    if (json?.status !== true) throw new Error('SmartAPI ' + endpoint + ' rejected the request')
    return json.data as T
  }

  private async request<T>(endpoint: Endpoint, input: object | (() => object), jwt?: string): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try { return await this.requestOnce<T>(endpoint, input, jwt) }
      catch (error) {
        if (!(error instanceof RateLimited)) throw error
        const wait = Math.max(error.delay, 2000 * 2 ** attempt)
        this.next[endpoint] = Math.max(this.next[endpoint] ?? 0, this.env.now() + wait)
        if (attempt >= 2 || wait > 15_000) throw error
      }
    }
  }

  get connected() {
    return !!this.session && this.session.date === sessionDate(this.env.now()) && this.env.now() < this.session.expires
  }

  authenticate(): Promise<BrokerSession> {
    if (this.session && this.connected) return Promise.resolve(this.session)
    if (this.loginFailure && this.loginFailure.until > this.env.now()) return Promise.reject(this.loginFailure.error)
    this.loginPending ??= this.request<{ jwtToken?: string; feedToken?: string }>('login', () => ({
      clientcode: this.credentials.client, password: this.credentials.pin,
      totp: totp(this.credentials.secret, this.env.now()),
    })).then(data => {
      if (typeof data?.jwtToken !== 'string' || !data.jwtToken) throw new Error('SmartAPI login returned no session')
      this.session = { token: data.jwtToken, feed: data.feedToken, date: sessionDate(this.env.now()), expires: expiryFromToken(data.jwtToken) }
      return this.session
    }).catch(error => {
      this.loginFailure = { error, until: this.env.now() + 30_000 }
      throw error
    }).finally(() => { this.loginPending = undefined })
    return this.loginPending
  }

  async streamCredentials() {
    const { token, feed } = await this.authenticate()
    if (!feed) throw new Error('SmartAPI stream is unavailable')
    return { Authorization: token, 'x-feed-token': feed, 'x-api-key': this.credentials.key, 'x-client-code': this.credentials.client }
  }

  async get<T>(endpoint: 'quote' | 'candles' | 'search', body: object): Promise<T> {
    const { token: jwt } = await this.authenticate()
    try {
      return await this.request<T>(endpoint, body, jwt)
    } catch (error) {
      if (!(error instanceof SessionExpired)) throw error
      if (this.session?.token === jwt) this.session = undefined
      return this.request<T>(endpoint, body, (await this.authenticate()).token)
    }
  }
}
