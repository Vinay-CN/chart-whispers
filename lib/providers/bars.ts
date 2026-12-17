import { day, minute, session, sessionDate, type Calendar, type Timeframe } from '../core'
import type { Candle } from './types'

export const istOffset = 330 * minute
export const marketMidnight = (at: number) => Math.floor((at + istOffset) / day) * day - istOffset

export const intervals = {
  '5m': { api: 'FIVE_MINUTE', span: 5 * minute, days: 100 },
  '15m': { api: 'FIFTEEN_MINUTE', span: 15 * minute, days: 200 },
  '1h': { api: 'ONE_HOUR', span: 60 * minute, days: 400 },
  '1d': { api: 'ONE_DAY', span: day, days: 2000 },
  '1w': { api: 'ONE_DAY', span: day, days: 2000 },
}

export function monday(at: number) {
  return marketMidnight(at) - ((new Date(sessionDate(at)).getUTCDay() + 6) % 7) * day
}

export function weekly(daily: Candle[], from: number, through: number, calendar?: Calendar): Candle[] {
  const weeks = new Map<number, Candle[]>()
  for (const bar of daily) {
    const week = monday(bar.openAt)
    const group = weeks.get(week) ?? []
    group.push(bar)
    weeks.set(week, group)
  }
  const result: Candle[] = []
  for (const [week, bars] of weeks) {
    const sessions = Array.from({ length: 5 }, (_, i) => session(week + i * day, calendar)).filter(h => h !== null)
    const end = sessions.at(-1)?.close
    if (end === undefined || end < from || end > through || bars.length !== sessions.length
      || !sessions.every(h => bars.some(bar => bar.closeAt === h.close))) continue
    const first = bars[0]
    const last = bars[bars.length - 1]
    result.push({
      timeframe: '1W', openAt: first.openAt, closeAt: end, complete: true, open: first.open, close: last.close,
      high: Math.max(...bars.map(bar => bar.high)), low: Math.min(...bars.map(bar => bar.low)),
      volume: bars.reduce((sum, bar) => sum + bar.volume, 0),
    })
  }
  return result
}

export const intervalFor = (tf: Timeframe) => intervals[tf.toLowerCase() as keyof typeof intervals]
