import { expect, it } from 'vitest'
import { atr, references, oiLevels } from '../../lib/core'
import { bar, min, now, time } from './fixtures'

const daily = (date: string, high: number, low: number, close: number) =>
  bar(close, time(date, '15:30'), { high, low, timeframe: '1D' })

it('uses the prior session and prior completed calendar periods, excluding unfinished candles', () => {
  const history = [
    daily('2026-12-16', 110, 90, 94), daily('2026-12-15', 140, 90, 99),
    daily('2026-12-11', 105, 70, 100), daily('2026-12-07', 112, 90, 99),
    daily('2026-11-30', 150, 60, 100), daily('2026-11-02', 120, 45, 100),
    daily('2026-10-30', 200, 10, 100), daily('2026-12-17', 500, 1, 100),
    { ...daily('2026-12-10', 999, 10, 100), complete: false }, bar(900),
  ]
  expect(references(history, now)).toEqual({
    previousDay: { high: 110, low: 90 }, previousWeek: { high: 112, low: 70 },
    previousMonth: { high: 150, low: 45 },
    pivots: { pivot: 98, r1: 106, s1: 86, r2: 118, s2: 78, r3: 138, s3: 58, r4: 158, s4: 38 },
    cpr: { bottom: 96, top: 100 },
  })
  expect(references(history, now, { holidays: ['2026-12-16'] }).previousDay?.high).toBe(140)
  expect(references([daily('2026-12-16', 100, 100, 100)], now).cpr).toEqual({ bottom: 100, top: 100 })
  expect(references([daily('2026-12-16', 110, 90, 106)], now).cpr).toEqual({ bottom: 100, top: 104 })
  expect(references([daily('2026-12-16', 1, 100, 90)], now)).toEqual({
    previousDay: null, previousWeek: null, previousMonth: null, pivots: null, cpr: null,
  })
  expect(references([daily('2026-12-11', 110, 90, 100)], time('2026-12-14')).previousDay?.high).toBe(110)
})
it('seeds Wilder ATR with the mean true range, includes gaps and filters timeframe/finality', () => {
  const candles = [bar(100, now - 10 * min), bar(105, now - 5 * min), bar(99),
    bar(200, now + min), bar(500, now, { complete: false }), bar(400, now, { timeframe: '15m' })]
  expect(atr(candles.reverse(), '5m', now, 2)).toBe(5.5)
  expect(atr(candles, '5m', now)).toBeNull()
  expect(atr(Array.from({ length: 14 }, (_, i) => bar(100, now - i * min)), '5m', now)).toBe(2)
  expect(() => atr([], '1D', now, 0)).toThrow()
})
it('chooses the lower strike on ties within a single current expiry and reports missing sides', () => {
  const chain = { expiry: '2026-12-29', capturedAt: now - min, strikes: [
    { strike: 110, call: 20, put: 20 }, { strike: 100, call: 20, put: 10 },
    { strike: 90, call: 1, put: 0 }, { strike: -1, call: 999, put: 999 },
  ] }
  expect(oiLevels(chain, chain.expiry, now)).toEqual({
    call: 100, put: 110, expiry: chain.expiry, ageMs: min,
  })
  expect(oiLevels({ ...chain, strikes: [{ strike: 10, put: 12 }] }, chain.expiry, now)).toMatchObject({ call: null, put: 10 })
  expect(oiLevels(chain, '2027-01-26', now)).toBeNull()
  expect(oiLevels(chain, chain.expiry, now - 2 * min)).toBeNull()
  expect(oiLevels(chain, chain.expiry, time('2027-01-05'))).toBeNull()
})
