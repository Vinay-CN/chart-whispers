import { expect, it } from 'vitest'
import { AngelOneProvider } from '../lib/providers/angel-one-provider'
import { totp } from '../lib/providers/smart-api'
import { toCoreQuote } from '../lib/providers'
import type { Stock } from '../lib/providers/catalog'
import { acceptQuote } from '../lib/core'
import { min, time } from './core/fixtures'

const initial = time('2026-12-17', '10:00')
const stocks: Stock[] = Array.from({ length: 101 }, (_, i) => ({
  symbol: 'S' + i, name: 'Stock', lot_size: 1, sector: 'Sector', angel_token: '',
}))
stocks.push({ symbol: 'NIFTY', instrument_type: 'index', name: 'Index', lot_size: 10, sector: 'Index', angel_token: '' })
const master = [
  ...stocks.slice(0, 101).map((s, i) => ({ symbol: s.symbol + '-EQ', token: String(i + 1), exch_seg: 'NSE' })),
  { name: 'NIFTY', symbol: 'Nifty 50', exch_seg: 'NSE', token: '99926000', instrumenttype: 'AMXIDX' },
  { symbol: 'S0-EQ', token: '700', exch_seg: 'BSE' },
  ...['CE', 'PE'].map((side, i) => ({
    name: 'NIFTY', symbol: 'NIFTY29DEC2625000' + side, token: String(800 + i), exch_seg: 'NFO',
    instrumenttype: 'OPTIDX', expiry: '29DEC2026', strike: '2500000.0000',
  })),
]
const ok = (data: unknown) => Response.json({ status: true, data })

function setup() {
  let now = initial
  let expirations = 0
  let unauthorized = false
  let rateLimited = false
  let missingOi = false
  let loginCount = 0
  const requests: { at: number; tokens: string[]; auth?: string }[] = []
  const candleRequests: Record<string, string>[] = []
  let masterLoads = 0
  const http: typeof fetch = async (url, init) => {
    const address = String(url)
    if (address.endsWith('.json')) {
      masterLoads++
      expect(init?.headers).toBeUndefined()
      return Response.json(master)
    }
    const body = JSON.parse(String(init?.body))
    if (address.endsWith('loginByPassword')) {
      expect(body).toMatchObject({ clientcode: 'fake-client', password: 'fake-pin', totp: /^\d{6}$/ })
      expect((init?.headers as Record<string, string>)['X-PrivateKey']).toBe('fake-key')
      return ok({ jwtToken: 'session-' + ++loginCount })
    }
    if (address.endsWith('getCandleData')) {
      candleRequests.push(body)
      return ok([['2026-12-17T09:55:00+05:30', 10, 12, 9, 11, 100],
        ['2026-12-17T10:00:00+05:30', 11, 13, 10, 12, 50]])
    }
    expect(body.mode).toBe('FULL')
    const tokens = (body.exchangeTokens.NSE ?? body.exchangeTokens.NFO) as string[]
    requests.push({ at: now, tokens, auth: (init?.headers as Record<string, string>).Authorization })
    if (unauthorized) {
      unauthorized = false
      return new Response(null, { status: 401 })
    }
    if (rateLimited) {
      rateLimited = false
      return new Response(null, { status: 429, headers: { 'Retry-After': '3' } })
    }
    if (expirations > 0) {
      expirations--
      return Response.json({ status: false, errorcode: 'AG8002', message: 'Sensitive broker error' })
    }
    return ok({ fetched: tokens.filter(token => token !== '3').map(token => ({
      symbolToken: token, ltp: 100, opnInterest: missingOi && token === '800' ? undefined : 42,
      ...(token === '1' ? { exchTradeTime: '17-Dec-2026 09:58:00' } : {}),
      ...(token === '4' ? { exchTradeTime: 'invalid', exchFeedTime: '17-Dec-2026 10:00:00' } : {}),
    })) })
  }
  const provider = AngelOneProvider.start({
    key: 'fake-key', client: 'fake-client', pin: 'fake-pin', secret: 'JBSWY3DPEHPK3PXP',
  }, stocks, { http, now: () => now, sleep: async ms => { now += ms } })
  return { provider, requests, candleRequests, logins: () => loginCount, loads: () => masterLoads,
    expire: (count = 1) => { expirations = count }, advance: (at: number) => { now = at },
    omitOi: () => { missingOi = true }, rejectHttp: () => { unauthorized = true }, limit: () => { rateLimited = true } }
}

it('resolves cash and index instruments at startup and paces batches of at most 50 symbols', async () => {
  const run = setup()
  const provider = await run.provider
  expect(run.loads()).toBe(1)
  const quotes = await provider.getLtp([...stocks.map(s => s.symbol), 'S0', 'unknown'])
  expect(run.requests.map(r => r.tokens.length)).toEqual([50, 50, 2])
  expect(run.requests[1].at - run.requests[0].at).toBeGreaterThanOrEqual(1000)
  expect(run.requests[2].tokens).toContain('99926000')
  expect(quotes.S0).toEqual({ price: 100, timestamp: initial - 2 * min, quote_time_source: 'exchange' })
  expect(acceptQuote(toCoreQuote(quotes.S0!), initial)).toBeNull()
  expect(quotes.S1).toEqual({ price: 100, timestamp: initial, quote_time_source: 'fetch' })
  expect(quotes.S2).toBeUndefined()
  expect(quotes.S3).toBeUndefined()
  await provider.getLtp(['S0'])
  expect(run.loads()).toBe(1)
  expect(run.logins()).toBe(1)
})

it('shares concurrent login, re-authenticates once after expiry and logs in on an IST date change', async () => {
  const run = setup()
  const provider = await run.provider
  await Promise.all([provider.getLtp(['S0']), provider.getLtp(['S1'])])
  expect(run.logins()).toBe(1)
  run.expire()
  await provider.getLtp(['S1'])
  expect(run.requests.slice(-2).map(row => row.auth)).toEqual(['Bearer session-1', 'Bearer session-2'])
  run.advance(time('2026-12-18', '09:15'))
  await provider.getLtp(['S1'])
  expect(run.logins()).toBe(3)
})

it('stops after a rejected retry and keeps broker response text out of errors', async () => {
  const run = setup()
  const provider = await run.provider
  run.expire(4)
  await expect(provider.getLtp(['S0'])).rejects.toThrow(/^SmartAPI session expired$/)
  expect(run.logins()).toBe(2)
  expect(run.requests).toHaveLength(2)
})

it('converts historical open stamps to completed closes and assembles OI by expiry', async () => {
  const run = setup()
  const provider = await run.provider
  const bars = await provider.getCandles('S0', '5m', new Date(initial - min), new Date(initial))
  expect(run.candleRequests).toEqual([expect.objectContaining({ exchange: 'NSE', interval: 'FIVE_MINUTE', symboltoken: '1' })])
  expect(bars).toEqual([{
    openAt: initial - 5 * min, closeAt: initial, complete: true, timeframe: '5m',
    open: 10, high: 12, low: 9, close: 11, volume: 100,
  }])
  expect(await provider.getOptionChain('NIFTY', '2026-12-29')).toMatchObject({
    status: 'ok', strikes: [{ strike: 25000, call: 42, put: 42 }],
  })
  expect(await provider.getOptionChain('NIFTY', '2027-01-26')).toMatchObject({ status: 'not_supported' })
  run.omitOi()
  expect(await provider.getOptionChain('NIFTY', '2026-12-29')).toMatchObject({ status: 'unavailable' })
})

it('matches the RFC 6238 SHA-1 vector shortened to six digits', () => {
  expect(totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59_000)).toBe('287082')
})

it('refreshes on HTTP 401 and honors Retry-After without creating another session', async () => {
  const run = setup()
  const provider = await run.provider
  run.rejectHttp()
  expect((await provider.getLtp(['S1'])).S1?.price).toBe(100)
  expect(run.requests.map(row => row.auth)).toEqual(['Bearer session-1', 'Bearer session-2'])
  run.limit()
  expect((await provider.getLtp(['S1'])).S1?.price).toBe(100)
  expect(run.requests[3].at - run.requests[2].at).toBeGreaterThanOrEqual(3000)
  expect(run.logins()).toBe(2)
})

it('resolves a missing index only through an exact NSE cash lookup', async () => {
  const index: Stock = { symbol: 'NIFTYFPI', name: 'Nifty India FPI 150', sector: 'Index',
    instrument_type: 'index', angel_token: '', lot_size: 1 }
  const searched: string[] = []
  let now = initial
  const http: typeof fetch = async (url, init) => {
    const address = String(url)
    if (address.endsWith('.json')) return Response.json(master)
    if (address.endsWith('loginByPassword')) return ok({ jwtToken: 'session' })
    const { searchscrip } = JSON.parse(String(init?.body))
    searched.push(searchscrip)
    return searchscrip === index.symbol
      ? Response.json({ status: false, message: 'No data found' })
      : ok([{ exchange: 'NFO', tradingsymbol: index.name, symboltoken: '111' },
        { exchange: 'NSE', tradingsymbol: index.name, symboltoken: '99929999' }])
  }
  const provider = await AngelOneProvider.start({ key: 'key', client: 'client', pin: 'pin', secret: 'JBSWY3DPEHPK3PXP' },
    [stocks[0], index], { http, now: () => now, sleep: async ms => { now += ms } })
  expect(provider.missingSymbols).toEqual(['NIFTYFPI'])
  await provider.connect()
  expect(searched).toEqual([index.symbol, index.name])
  expect(provider.missingSymbols).toEqual([])
  expect(provider.tokenFor(index.symbol)).toBe('99929999')
})
