import { completed, day, minute, positive, session, sessionDate, type Calendar, type Candle, type Timeframe } from './session'

function range(bars: readonly Candle[]) {
  if (!bars.length) return null
  return { high: Math.max(...bars.map(c => c.high)), low: Math.min(...bars.map(c => c.low)) }
}

// Daily input is the available session history for one symbol, with close times in IST.
export function references(history: readonly Candle[], now: number, calendar?: Calendar) {
  return referenceSnapshot(history, now, calendar).values
}

export function referenceSnapshot(history: readonly Candle[], now: number, calendar?: Calendar) {
  const today = sessionDate(now)
  const date = new Date(today)
  const monday = date.getTime() - ((date.getUTCDay() + 6) % 7) * day
  const lastMonth = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1)).toISOString().slice(0, 7)
  let previous = date.getTime() - day
  while (!session(previous, calendar)) previous -= day
  const days = history.filter(c => completed(c, '1D', now, calendar))
  const prior = days.find(c => sessionDate(c.closeAt) === sessionDate(previous))
  const week = days.filter(c => {
    const date = Date.parse(sessionDate(c.closeAt))
    return date >= monday - 7 * day && date < monday
  })
  const month = days.filter(c => sessionDate(c.closeAt).startsWith(lastMonth))
  const previousWeek = range(week)
  const previousMonth = range(month)
  const asOf = (bars: Candle[]) => bars.length ? Math.max(...bars.map(bar => bar.closeAt)) : null
  const source = { timeframe: '1D' as const, day: prior?.closeAt ?? null, week: asOf(week), month: asOf(month) }
  if (!prior) return { source, values: { previousDay: null, previousWeek, previousMonth, pivots: null, cpr: null } }

  const { high, low, close } = prior
  const pivot = (high + low + close) / 3
  const width = high - low
  const bc = (high + low) / 2
  const tc = 2 * pivot - bc
  const values = {
    previousDay: { high, low }, previousWeek, previousMonth,
    pivots: {
      pivot, r1: 2 * pivot - low, s1: 2 * pivot - high,
      r2: pivot + width, s2: pivot - width,
      r3: pivot + 2 * width, s3: pivot - 2 * width,
      r4: pivot + 3 * width, s4: pivot - 3 * width,
    },
    cpr: { bottom: Math.min(bc, tc), top: Math.max(bc, tc) },
  }
  return { source, values }
}

export function atr(history: readonly Candle[], timeframe: Timeframe, now: number, period = 14, calendar?: Calendar) {
  if (!Number.isInteger(period) || period < 1) throw new RangeError('Invalid ATR period')
  const candles = history.filter(c => completed(c, timeframe, now, calendar)).sort((a, b) => a.closeAt - b.closeAt)
  if (candles.length < period) return null
  let average = 0
  for (const [i, { high, low }] of candles.entries()) {
    const previous = candles[i - 1]?.close ?? low
    const tr = Math.max(high, previous) - Math.min(low, previous)
    // Seed with an arithmetic mean, then use Wilder's 1/period smoothing.
    average += (tr - average) / Math.min(i + 1, period)
  }
  return average
}

type Strike = { strike: number; call?: number; put?: number }
type Chain = { expiry: string; capturedAt: number; strikes: readonly Strike[] }

function maxStrike(strikes: readonly Strike[], side: 'call' | 'put') {
  let best: number | null = null
  let max = -1
  for (const row of strikes) {
    const oi = row[side]
    if (!positive(row.strike) || oi === undefined || !Number.isSafeInteger(oi) || oi < 0) continue
    if (oi > max || (oi === max && best !== null && row.strike < best)) {
      max = oi
      best = row.strike
    }
  }
  return best
}

export function oiLevels(chain: Chain, currentExpiry: string, now: number) {
  const ageMs = now - chain.capturedAt
  if (chain.expiry !== currentExpiry || currentExpiry < sessionDate(now) || !Number.isFinite(ageMs) || ageMs < 0) return null
  return { expiry: currentExpiry, ageMs, call: maxStrike(chain.strikes, 'call'), put: maxStrike(chain.strikes, 'put') }
}

export const oiLifetime = 3 * minute
export type OiSample = { expiry: string; capturedAt: number; openInterest: number }

export function freshOi(sample: Pick<OiSample, 'expiry' | 'capturedAt'>, now: number) {
  const age = now - sample.capturedAt
  return age >= 0 && age < oiLifetime && sample.expiry >= sessionDate(now) &&
    sessionDate(sample.capturedAt) === sessionDate(now)
}

// A change is between two observations, never across a roll, a session boundary or a collection gap.
export function oiChange(current: OiSample, previous: OiSample | undefined, now: number) {
  if (!previous || current.expiry !== previous.expiry || current.capturedAt <= previous.capturedAt ||
    !freshOi(current, now) || !freshOi(previous, current.capturedAt) ||
    ![current, previous].every(row => Number.isSafeInteger(row.openInterest) && row.openInterest >= 0)) return null
  return current.openInterest - previous.openInterest
}
