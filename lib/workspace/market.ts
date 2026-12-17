import type { Candle, PriceQuote } from '../providers/types'
export const demoTime = Date.parse('2026-12-17T12:30:00+05:30')
export type MarketSnapshot = {
  now: number
  quotes: Partial<Record<string, PriceQuote>>
  candles: Record<string, Candle[]>
  atrBySeries?: Record<string, number | null>
  expiry: Partial<Record<string, string>>
  degraded: boolean
}
