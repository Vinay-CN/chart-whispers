import holidays from '../../data/nse_holidays.json'

// All instants are epoch milliseconds. India uses UTC+05:30 year-round.
export const minute = 60_000
export const day = 1440 * minute
const ist = 330 * minute
export type Calendar = { open?: string; close?: string; holidays?: readonly string[] }
export type Timeframe = '5m' | '15m' | '1h' | '1D' | '1W' | '1d' | '1w'
export type Candle = {
  timeframe: Timeframe
  closeAt: number
  complete: boolean
  high: number
  low: number
  close: number
}
export type Quote = { price: number; fetchedAt: number; exchangeAt?: number | null }
export type AcceptedQuote = { price: number; at: number; source: 'exchange' | 'fetch' }

export function positive(value: number) {
  return Number.isFinite(value) && value > 0
}

export function sessionDate(at: number) {
  return new Date(at + ist).toISOString().slice(0, 10)
}

function clock(value: string) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new RangeError('Expected HH:mm in Asia/Kolkata')
  const [hours, minutes] = value.split(':').map(Number)
  return (hours * 60 + minutes) * minute
}

export function sessionMidnight(at: number) {
  return Math.floor((at + ist) / day) * day - ist
}

export function session(at: number, calendar: Calendar = {}) {
  const midnight = sessionMidnight(at)
  const open = midnight + clock(calendar.open ?? '09:15')
  const close = midnight + clock(calendar.close ?? '15:30')
  if (close <= open) throw new RangeError('Market close must follow open')
  const weekday = new Date(midnight + ist).getUTCDay()
  if (!weekday || weekday === 6 || (calendar.holidays ?? holidays).includes(sessionDate(at))) return null
  return { open, close, midnight }
}

export function marketOpen(at: number, calendar?: Calendar) {
  const hours = session(at, calendar)
  return !!hours && at >= hours.open && at <= hours.close
}

export function nextPoll(at: number, calendar?: Calendar) {
  const hours = session(at, calendar)
  return hours && at >= hours.open && at < hours.close ? Math.min(at + minute, hours.close) : null
}

export function acceptQuote(q: Quote | null, now: number, previousAt = -Infinity, calendar?: Calendar): AcceptedQuote | null {
  if (!q || !positive(q.price)) return null
  const at = q.exchangeAt ?? q.fetchedAt
  const hours = session(now, calendar)
  if (!hours || now > hours.close || !(at >= hours.open && at <= now && at > previousAt && now - at <= minute)) return null
  return { price: q.price, at, source: q.exchangeAt == null ? 'fetch' : 'exchange' }
}

export function completed(c: Candle, timeframe: Timeframe, now: number, calendar?: Calendar) {
  if (!c.complete || c.closeAt > now || c.timeframe.toLowerCase() !== timeframe.toLowerCase()
    || !positive(c.close) || !positive(c.low) || !positive(c.high) || c.low > c.close || c.close > c.high) return false
  const hours = session(c.closeAt, calendar)
  if (!hours || c.closeAt < hours.open || c.closeAt > hours.close) return false
  const period = timeframe.toLowerCase()
  if (period !== '1d' && period !== '1w') return true
  if (c.closeAt !== hours.close) return false
  if (period === '1w') {
    const weekday = new Date(hours.midnight + ist).getUTCDay()
    for (let offset = 1; weekday + offset <= 5; offset++) {
      if (session(c.closeAt + offset * day, calendar)) return false
    }
  }
  return true
}

export function latestClose(candles: readonly Candle[], timeframe: Timeframe, now: number, calendar?: Calendar) {
  let latest: Candle | undefined
  for (const bar of candles) {
    if ((!latest || bar.closeAt > latest.closeAt) && completed(bar, timeframe, now, calendar)) latest = bar
  }
  return latest
}
