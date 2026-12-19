import type { Calendar } from '../core'
import type { Candle, FuturesOi, PriceQuote } from '../providers/types'
export const demoTime = Date.parse('2026-12-17T12:30:00+05:30')
export type MarketSnapshot = {
  now: number
  provider?: 'angel' | 'mock'
  calendar?: Calendar
  isOpen?: boolean
  lastTickAt?: number
  warnings?: string[]
  closedPrices?: Partial<Record<string, { price: number; at: number }>>
  quotes: Partial<Record<string, PriceQuote>>
  candles: Record<string, Candle[]>
  atrBySeries?: Record<string, number | null>
  expiry: Partial<Record<string, string>>
  futuresOi?: FuturesOi
  degraded: boolean
}
