import { expect, it } from 'vitest'
import { MockProvider, readMockSeedPrices, readSymbolUniverse } from '../lib/providers/mock-provider'
import { oiLevels } from '../lib/core'
import { time } from './core/fixtures'

const at = time('2026-12-17', '10:00')
const universe = readSymbolUniverse()

it('quotes every catalog stock and index independently of request order and repeats with the same seed and clock', async () => {
  const symbols = universe.map(row => row.symbol)
  const a = new MockProvider(universe, 42, () => at)
  const b = new MockProvider(universe, 42, () => at)
  const quotes = await a.getLtp(symbols)
  expect(Object.keys(quotes)).toHaveLength(universe.length)
  expect(universe.filter(row => row.instrument_type === 'index')).toHaveLength(6)
  for (const symbol of symbols) expect(quotes[symbol]).toEqual({
    price: expect.any(Number), previousClose: expect.any(Number), timestamp: at, quote_time_source: 'fetch',
  })
  const anchors = readMockSeedPrices()
  expect([...anchors.keys()].sort()).toEqual([...symbols].sort())
  for (const symbol of symbols) expect(Math.abs(quotes[symbol]!.price / anchors.get(symbol)! - 1)).toBeLessThan(0.05)
  const daily = await a.getCandles('NIFTY', '1D', new Date(time('2026-12-16', '09:15')), new Date(at))
  expect(quotes.NIFTY?.previousClose).toBe(daily.at(-1)?.close)
  expect(await b.getLtp([...symbols].reverse())).toEqual(quotes)
  expect(await a.getLtp(['UNKNOWN'])).toEqual({})
  const next = new MockProvider(universe, 42, () => at + 60_000)
  expect((await next.getLtp(['NIFTY'])).NIFTY?.price).not.toBe(quotes.NIFTY?.price)
})

it('makes deterministic completed OHLCV for every timeframe and aligns candles with LTP', async () => {
  const start = new Date(time('2026-12-07', '09:15'))
  const end = new Date(at)
  const mock = new MockProvider(universe, 42, () => at)
  for (const tf of ['5m', '15m', '1h', '1D', '1W'] as const) {
    const bars = await mock.getCandles('NIFTY', tf, start, end)
    expect(bars.length).toBeGreaterThan(0)
    expect(bars).toEqual(await mock.getCandles('NIFTY', tf, start, end))
    for (const bar of bars) {
      expect(bar.complete && bar.openAt < bar.closeAt && bar.closeAt <= at).toBe(true)
      expect(bar.low).toBeLessThanOrEqual(Math.min(bar.open, bar.close))
      expect(bar.high).toBeGreaterThanOrEqual(Math.max(bar.open, bar.close))
    }
    if (tf === '5m') expect(bars.at(-1)?.close).toBe((await mock.getLtp(['NIFTY'])).NIFTY?.price)
    if (tf === '1W') expect(bars.at(-1)?.closeAt).toBe(time('2026-12-11', '15:30'))
  }
})

it('provides a deterministic option chain usable by the core OI calculation', async () => {
  const mock = new MockProvider(universe, 42, () => at)
  const expiry = '2026-12-29'
  const chain = await mock.getOptionChain('NIFTY', expiry)
  expect(chain).toEqual(await mock.getOptionChain('NIFTY', expiry))
  if (chain.status !== 'ok') throw new Error('Missing mock chain')
  const levels = oiLevels(chain, expiry, at)!
  expect(levels.call).toBeGreaterThan(levels.put!)
})

it('provides two deterministic one-minute futures observations for every demo symbol', async () => {
  const mock = new MockProvider(universe, 42, () => at)
  const symbols = universe.map(row => row.symbol)
  const samples = await mock.getFuturesOi([...symbols, 'UNKNOWN'])
  expect(Object.keys(samples)).toHaveLength(symbols.length)
  expect(samples).toEqual(await mock.getFuturesOi(symbols.reverse()))
  for (const symbol of symbols) {
    expect(samples[symbol]?.current.capturedAt).toBe(at)
    expect(samples[symbol]?.previous?.capturedAt).toBe(at - 60_000)
  }
})
