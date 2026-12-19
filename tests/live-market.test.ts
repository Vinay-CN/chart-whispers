import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { LiveQuotes, previousCompletedClose } from '../lib/providers/live-quotes'
import { loadScripMaster, scripObjects } from '../lib/providers/scrip-master'
import { configuredMarket } from '../lib/providers/market-config'
import { decodeQuotePacket } from '../lib/providers/quote-stream'
import type { Candle, PriceProvider } from '../lib/providers/types'
import { time } from './core/fixtures'

it('decodes the SmartAPI v2 NSE LTP frame in paise with an exchange timestamp', () => {
  const data = new ArrayBuffer(51)
  const view = new DataView(data)
  const timestamp = time('2026-12-18', '10:00')
  view.setUint8(0, 1)
  view.setUint8(1, 1)
  new Uint8Array(data, 2, 25).set(new TextEncoder().encode('2885'))
  view.setBigInt64(35, BigInt(timestamp), true)
  view.setBigInt64(43, BigInt(149_225), true)
  expect(decodeQuotePacket(data)).toEqual({ token: '2885', quote: { price: 1492.25, timestamp, quote_time_source: 'exchange' } })
  view.setUint8(1, 2)
  expect(decodeQuotePacket(data)).toBeNull()
})

it('streams the instrument master even across UTF-8 and JSON escape boundaries', async () => {
  const rows = [{ name: 'Śrī "test" }', token: '1' }, { name: 'Next', token: '2' }]
  const bytes = new TextEncoder().encode(JSON.stringify(rows))
  const stream = new ReadableStream<Uint8Array>({ start(controller) {
    for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
    controller.close()
  } })
  const result = []
  for await (const row of scripObjects(stream)) result.push(row)
  expect(result).toEqual(rows)
})

it('shares one master download per day and keeps the previous file across a failed refresh and restart', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cw-master-'))
  try {
    const file = join(dir, 'instruments.json')
    let now = time('2026-12-17', '10:00')
    const http = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json([{ symbol: 'RELIANCE-EQ', token: '1', exch_seg: 'NSE' }]))
      .mockRejectedValueOnce(new Error('offline'))
    const env = { http, now: () => now, sleep: async () => {} }
    const stocks = [{ symbol: 'RELIANCE', name: 'Reliance', lot_size: 1, sector: 'Energy', angel_token: '' }]
    const [first, concurrent] = await Promise.all([loadScripMaster(env, stocks, file), loadScripMaster(env, stocks, file)])
    expect(first).toEqual(concurrent)
    expect(first.date).toBe('2026-12-17')
    expect(http).toHaveBeenCalledTimes(1)
    expect(http.mock.calls[0][1]?.headers).toBeUndefined()
    now = time('2026-12-18', '10:00')
    expect(await loadScripMaster(env, stocks, file)).toEqual(first)
    expect(await loadScripMaster(env, stocks, file)).toEqual(first)
    expect(http).toHaveBeenCalledTimes(2)
  } finally { await rm(dir, { recursive: true, force: true }) }
})

it('serves cached quotes on a five-second scan and uses a two-second chart fallback', async () => {
  let now = time('2026-12-18', '10:00')
  const getLtp = vi.fn<PriceProvider['getLtp']>(async symbols =>
    Object.fromEntries(symbols.map(symbol => [symbol, { price: 102, timestamp: now, quote_time_source: 'exchange' }])))
  const prices = new LiveQuotes({ getLtp, getCandles: async () => [], getOptionChain: async () => ({ status: 'not_supported', reason: 'test' }) }, {}, () => now)
  const first = await prices.read(['RELIANCE'])
  now += 4999
  expect(await prices.read(['RELIANCE'])).toEqual(first)
  now += 1
  expect((await prices.read(['RELIANCE'])).quotes.RELIANCE?.timestamp).toBe(now)
  now += 1999
  await prices.read(['RELIANCE'], true)
  expect(getLtp).toHaveBeenCalledTimes(2)
  now += 1
  await prices.read(['RELIANCE'], true)
  expect(getLtp).toHaveBeenCalledTimes(3)
  expect(prices.lastTickAt).toBe(now)
})

it('uses the configured last completed session close on weekends without polling LTP', async () => {
  const calendar = configuredMarket({ MARKET_OPEN: '09:16', MARKET_CLOSE: '15:35', MARKET_TZ: 'Asia/Kolkata' })
  const closeAt = time('2026-12-18', '15:35')
  const now = time('2026-12-19', '10:00')
  const candle: Candle = { timeframe: '1D', openAt: time('2026-12-18', '09:16'), closeAt, complete: true,
    open: 100, high: 106, low: 100, close: 105, volume: 30 }
  const getLtp = vi.fn<PriceProvider['getLtp']>()
  const getCandles = vi.fn<PriceProvider['getCandles']>(async () => [candle])
  const prices = new LiveQuotes({ getLtp, getCandles, getOptionChain: async () => ({ status: 'not_supported', reason: 'test' }) }, calendar, () => now)
  expect(previousCompletedClose(now, calendar)).toBe(closeAt)
  expect(previousCompletedClose(closeAt + 1, calendar)).toBe(closeAt)
  prices.remember('RELIANCE', { timestamp: closeAt, quote_time_source: 'exchange', price: 106 })
  const result = { quotes: {}, closedPrices: { RELIANCE: { price: 105, at: closeAt } } }
  expect(await prices.read(['RELIANCE'])).toEqual(result)
  expect(await prices.read(['RELIANCE'])).toEqual(result)
  expect(getLtp).not.toHaveBeenCalled()
  expect(getCandles).toHaveBeenCalledTimes(1)
  expect(prices.lastTickAt).toBeUndefined()
})
