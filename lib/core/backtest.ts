import { boundsAt, type Level } from './levels'
import { evaluate, initialState } from './alerts'
import { completed, day, minute, session, sessionDate, type Calendar, type Candle, type Timeframe } from './session'

export type BacktestPeriod = 1 | 3 | 6
export type ReplayRange = { from: number; through: number }
export type Touch = { at: number; price: number }
export type ReplayResult = { touches: Touch[]; respected: number; broken: number; unresolved: number }
export type ReplaySettings = { approachPct: number; cooldownMin: number }

export function backtestRange(through: number, months: BacktestPeriod): ReplayRange {
  const date = new Date(sessionDate(through) + 'T00:00:00Z')
  const dayOfMonth = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() - months)
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
  date.setUTCDate(Math.min(dayOfMonth, last))
  return { from: date.getTime() - 330 * minute, through }
}

export function replayCandles<T extends Candle>(candles: readonly T[], timeframe: Timeframe, range: ReplayRange, calendar?: Calendar) {
  const unique = new Map<number, T>()
  for (const candle of candles) {
    if (candle.closeAt >= range.from && completed(candle, timeframe, range.through, calendar) && !unique.has(candle.closeAt)) {
      unique.set(candle.closeAt, candle)
    }
  }
  return Array.from(unique.values()).sort((a, b) => a.closeAt - b.closeAt)
}

export function missingCandles(candles: readonly Candle[], timeframe: Timeframe, range: ReplayRange, calendar?: Calendar) {
  const present = new Set(candles.map(candle => candle.closeAt))
  const tf = timeframe.toLowerCase()
  const spans = { '5m': 5, '15m': 15, '1h': 60 }
  const span = spans[tf as keyof typeof spans]
  let missing = 0
  const midnight = Date.parse(sessionDate(range.from) + 'T00:00:00+05:30')
  for (let at = midnight; at <= range.through; at += day) {
    const hours = session(at, calendar)
    if (!hours) continue
    if (span) {
      for (let end = hours.open; end < hours.close;) {
        end = Math.min(end + span * minute, hours.close)
        if (end >= range.from && end <= range.through && !present.has(end)) missing++
      }
    } else if (hours.close >= range.from && !present.has(hours.close) &&
      completed({ timeframe, closeAt: hours.close, complete: true, high: 1, low: 1, close: 1 }, timeframe, range.through, calendar)) missing++
  }
  return missing
}

export function backtest(level: Level, candles: readonly Candle[], timeframe: Timeframe, range: ReplayRange,
  settings: ReplaySettings, calendar?: Calendar): ReplayResult {
  const current = { ...level, timeframe }
  let state = initialState(current, range.from - 1)
  const touches: Touch[] = []
  let respected = 0
  let broken = 0
  for (const candle of replayCandles(candles, timeframe, range, calendar)) {
    const at = candle.closeAt
    const edge = boundsAt(current, at)
    const canTouch = state.phase === 'idle' || state.phase === 'approaching'
    // One observation per bar. A qualifying close still wins inside evaluate.
    const price = canTouch && edge && candle.low <= edge.high && candle.high >= edge.low
      ? Math.max(edge.low, Math.min(edge.high, candle.close)) : candle.close
    const next = evaluate(current, state, { now: at, quote: { price, fetchedAt: at }, candles: [candle] }, settings, calendar)
    if (canTouch && next.state.phase === 'touched') touches.push({ at, price })
    if (next.outcome === 'respected') respected++
    if (next.outcome === 'broken') broken++
    state = next.state
  }
  return { touches, respected, broken, unresolved: Number(state.openTouchAt !== null) }
}
