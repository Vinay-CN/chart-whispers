import { boundsAt, distance, type Level } from './levels'
import { day, session, sessionMidnight, type AcceptedQuote, type Calendar, type Timeframe } from './session'

export const statsDimensions = ['label', 'kind', 'timeframe', 'sector', 'symbol'] as const
export type OutcomeSample = {
  at: number; result: 'respected' | 'broken' | 'unresolved'; symbol: string; label: string
  kind: 'support' | 'resistance'; timeframe: Timeframe; sector: string
}
export type Counts = { respected: number; broken: number; total: number; rate: number | null }

export function outcomeCounts(respected: number, broken: number): Counts {
  const total = respected + broken
  return { respected, broken, total, rate: total ? respected / total : null }
}

export function recentSessionRange(now: number, count: number, calendar?: Calendar) {
  let from = now
  for (let left = count; left > 0; from -= day) {
    const hours = session(from, calendar)
    if (hours && hours.open <= now && --left === 0) return { from: hours.midnight, to: now }
  }
  return { from, to: now }
}

export function aggregateStats(samples: readonly OutcomeSample[], range: { from: number; to: number }, calendar?: Calendar) {
  type Tally = { respected: number; broken: number }
  const totals: Tally = { respected: 0, broken: 0 }
  const groups = {
    label: new Map<string, Tally>(), kind: new Map<string, Tally>(), timeframe: new Map<string, Tally>(),
    sector: new Map<string, Tally>(), symbol: new Map<string, Tally>(),
  }
  for (const row of samples) {
    if (row.result === 'unresolved' || row.at < range.from || row.at > range.to || !session(row.at, calendar)) continue
    totals[row.result]++
    for (const dimension of statsDimensions) {
      const key = dimension === 'timeframe' && /^1[dw]$/i.test(row.timeframe) ? row.timeframe.toUpperCase() : row[dimension]
      const group = groups[dimension]
      const tally = group.get(key) ?? { respected: 0, broken: 0 }
      tally[row.result]++
      group.set(key, tally)
    }
  }
  const rows = (group: Map<string, Tally>) => Array.from(group, ([key, { respected, broken }]) =>
    ({ key, ...outcomeCounts(respected, broken) })).sort((a, b) => a.key.localeCompare(b.key))
  return { overall: outcomeCounts(totals.respected, totals.broken), by: {
    label: rows(groups.label), kind: rows(groups.kind), timeframe: rows(groups.timeframe),
    sector: rows(groups.sector), symbol: rows(groups.symbol),
  } }
}

export function staleLevel(level: Level, reviewedOrCreated: string | null, now: number,
  quote: Pick<AcceptedQuote, 'price' | 'at'> | null, interval = 14, calendar?: Calendar) {
  if (!level.active) return null
  const reviewed = reviewedOrCreated ? Date.parse(reviewedOrCreated) : NaN
  const days = Number.isSafeInteger(interval) && interval > 0 ? interval : 14
  let due = reviewed + days * day
  // If the deadline falls outside a session, wait for the next open. Once due,
  // keep the reminder visible until review, including on later weekends.
  while (due <= now) {
    const hours = session(due, calendar)
    if (hours && due <= hours.close) {
      due = Math.max(due, hours.open)
      break
    }
    due = sessionMidnight(due) + day
  }
  const reviewDue = !Number.isFinite(reviewed) || now >= due
  const bounds = quote && boundsAt(level, quote.at)
  const gap = quote && bounds ? distance(quote.price, bounds) : null
  const far = gap !== null && gap > 10
  return reviewDue || far ? { reviewDue, far, distance: gap } : null
}
