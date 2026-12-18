import { expect, it } from 'vitest'
import { backtest, backtestRange, replayCandles, missingCandles } from '../../lib/core/backtest'
import type { Candle, Level } from '../../lib/core'

const at = (date: string) => Date.parse(date + 'T15:30:00+05:30')
const from = Date.parse('2026-12-14T00:00:00+05:30')
const through = at('2026-12-18')
const level: Level = { id: '1', active: true, revision: 4, kind: 'support', low: 99, high: 100, timeframe: '15m' }
const bar = (date: string, close: number, low: number, complete = true): Candle =>
  ({ timeframe: '1D', closeAt: at(date), close, low, high: Math.max(close, 105), complete })
const bars = [bar('2026-12-14', 101, 100), bar('2026-12-15', 104, 101), bar('2026-12-16', 98, 97),
  bar('2026-12-17', 104, 102), bar('2026-12-18', 101, 99)]
const range = { from, through }
const settings = { approachPct: .5, cooldownMin: 30 }

it('replays current geometry on the chosen timeframe with break priority and unresolved exclusion', () => {
  const result = backtest(level, bars, '1D', range, settings)
  expect(result).toEqual({
    touches: [{ at: at('2026-12-14'), price: 100 }, { at: at('2026-12-18'), price: 100 }],
    respected: 1, broken: 1, unresolved: 1,
  })
  expect(backtest(level, [...bars].reverse(), '1D', range, settings)).toEqual(result)
  expect(backtest({ ...level, active: false }, bars, '1D', range, settings).touches).toEqual([])
})

it('sorts and deduplicates valid completed candles and reports missing expected closes', () => {
  const filtered = replayCandles([bars[4], bars[0], bars[0], bar('2026-12-15', 98, 97, false),
    bar('2026-12-19', 104, 102), { ...bars[1], timeframe: '15m' }], '1D', range)
  expect(filtered).toEqual([bars[0], bars[4]])
  expect(missingCandles(filtered, '1D', range)).toBe(3)
  expect(missingCandles([], '1W', range)).toBe(1)
  expect(missingCandles([], '1h', { from: through - 60_000, through })).toBe(1)
})

it('clamps calendar month subtraction at the end of a short month in Kolkata', () => {
  expect(backtestRange(at('2026-03-31'), 1)).toEqual({
    from: Date.parse('2026-02-28T00:00:00+05:30'), through: at('2026-03-31'),
  })
})
