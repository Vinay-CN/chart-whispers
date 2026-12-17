import type { Level, Candle, Quote } from '../../lib/core'

export const time = (day = '2026-12-17', clock = '10:00') => Date.parse(day + 'T' + clock + ':00+05:30')
export const now = time()
export const min = 60_000
export const level: Level = {
  id: 'b', kind: 'support', low: 100, high: 100, active: true, revision: 1, timeframe: '5m',
}
export const resistance: Level = { ...level, kind: 'resistance' }
export const line: Level = {
  ...level, kind: 'trendline', trend_role: 'support',
  t1: now + 10 * min, p1: 110, t2: now, p2: 100,
}
export const bar = (close: number, at = now, changes: Partial<Candle> = {}): Candle => ({
  close, high: close + 1, low: close - 1, closeAt: at, complete: true, timeframe: '5m', ...changes,
})
export const quote = (price: number, at = now): Quote => ({ price, fetchedAt: at })
