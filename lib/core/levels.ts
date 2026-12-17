import { acceptQuote, latestClose, positive, sessionDate, type Calendar, type Candle, type Quote, type Timeframe } from './session'

type Role = 'support' | 'resistance'
type Zone = { low: number; high: number }
type Bounds = Zone & { role: Role }
export type Level = Zone & {
  id: string
  kind: Role | 'trendline'
  trend_role?: Role | null
  t1?: number
  p1?: number
  t2?: number
  p2?: number
  active: boolean
  revision: number
  timeframe: Timeframe
}

function valid({ low, high }: Zone) {
  return positive(low) && positive(high) && low <= high
}

export function boundsAt(level: Level, at: number): Bounds | null {
  if (!valid(level)) return null
  const { kind, low, high, trend_role: role } = level
  if (kind !== 'trendline') return role == null ? { low, high, role: kind } : null
  const { t1, p1, t2, p2 } = level
  if (!role || t1 == null || t2 == null || !Number.isFinite(t1) || !Number.isFinite(t2) || t1 === t2
    || p1 == null || p2 == null || !positive(p1) || !positive(p2)) return null
  const [start, a, end, b] = t1 < t2 ? [t1, p1, t2, p2] : [t2, p2, t1, p1]
  const price = a + (b - a) * ((at - start) / (end - start))
  return positive(price) ? { low: price, high: price, role } : null
}

// Omit ATR for percent. Explicit null means ATR mode without usable history.
export function distance(price: number, zone: Zone, atr?: number | null) {
  if (!positive(price) || !valid(zone)) return null
  const gap = Math.max(zone.low - price, price - zone.high, 0)
  if (atr === undefined) return gap / price * 100
  return atr !== null && positive(atr) ? gap / atr : null
}

export function inZone(price: number, zone: Zone) {
  return distance(price, zone) === 0
}

export function nearSupport(price: number, b: Bounds, threshold: number, atr?: number | null) {
  return b.role === 'support' && price > b.high && (distance(price, b, atr) ?? Infinity) <= threshold
}

export function nearResistance(price: number, b: Bounds, threshold: number, atr?: number | null) {
  return b.role === 'resistance' && price < b.low && (distance(price, b, atr) ?? Infinity) <= threshold
}

export function beyond(close: number, b: Bounds) {
  return b.role === 'support' ? close < b.low : close > b.high
}

export function brokeToday(level: Level, candles: readonly Candle[], now: number, calendar?: Calendar) {
  const bar = latestClose(candles, level.timeframe, now, calendar)
  if (!bar || sessionDate(bar.closeAt) !== sessionDate(now)) return null
  const b = boundsAt(level, bar.closeAt)
  if (!b || !beyond(bar.close, b)) return null
  return b.role === 'support' ? 'down' : 'out'
}

export function rankStocks<T extends { symbol: string; distance: number }>(stocks: readonly T[]) {
  return [...stocks].sort((a, b) => a.distance - b.distance || a.symbol.localeCompare(b.symbol))
}

// One symbol per scan. A match never changes which level is nearest.
export function scan(levels: readonly Level[], quote: Quote | null, candles: readonly Candle[], now: number,
  threshold: number, atr?: number | null | ((timeframe: Timeframe) => number | null), calendar?: Calendar) {
  if (!positive(threshold)) throw new RangeError('Invalid approach threshold')
  const q = acceptQuote(quote, now, undefined, calendar)
  const filters = { near_support: false, near_resistance: false, in_zone: false, broke_out_today: false, broke_down_today: false }
  let nearest: { id: string; percent: number; distance: number | null } | null = null
  let approaching = false
  for (const level of levels) {
    if (!level.active) continue
    const direction = brokeToday(level, candles, now, calendar)
    filters.broke_out_today ||= direction === 'out'
    filters.broke_down_today ||= direction === 'down'
    if (!q) continue
    const b = boundsAt(level, q.at)
    if (!b) continue
    const percent = distance(q.price, b)!
    const scale = typeof atr === 'function' ? atr(level.timeframe) : atr
    const gap = distance(q.price, b, scale)
    approaching ||= gap !== null && gap <= threshold
    if (!nearest || percent < nearest.percent || (percent === nearest.percent && level.id < nearest.id)) {
      nearest = { id: level.id, percent, distance: gap }
    }
    filters.in_zone ||= inZone(q.price, b)
    filters.near_support ||= nearSupport(q.price, b, threshold, scale)
    filters.near_resistance ||= nearResistance(q.price, b, threshold, scale)
  }
  return { nearest, filters, approaching }
}
