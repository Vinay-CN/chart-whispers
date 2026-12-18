import { boundsAt, initialState, revise, type Level, type Timeframe } from '../core'

export const timeframes = ['5m', '15m', '1h', '1D', '1W'] as const
export const timeframeLabel = (value: Timeframe) => value === '1d' ? '1D' : value === '1w' ? '1W' : value
export type SavedLevel = Level & {
  symbol: string; label: string; notes: string; tags: string[]; lastReviewedAt?: string | null; createdAt?: string
  sourceTimeframe?: Timeframe | null
}
export type Template = { id: string; name: string; levels: SavedLevel[] }
export type Instrument = { symbol: string; name: string; sector: string; lot: number; type: 'stock' | 'index' }

export function normalizeLevel(level: SavedLevel, catalog: readonly Instrument[]) {
  if (!catalog.some(row => row.symbol === level.symbol)) throw new Error('Choose a symbol from the F&O catalog.')
  if (!level.label.trim()) throw new Error('Enter a level label.')
  if (!timeframes.includes(timeframeLabel(level.timeframe) as typeof timeframes[number])) throw new Error('Choose a supported timeframe.')
  if (!['support', 'resistance', 'trendline'].includes(level.kind)) throw new Error('Choose a level kind.')
  const normalized = { ...level, label: level.label.trim(), timeframe: timeframeLabel(level.timeframe) }
  if (normalized.kind === 'trendline') {
    if (normalized.t1 === undefined || normalized.t2 === undefined || normalized.p1 === undefined || normalized.p2 === undefined ||
      (normalized.trend_role !== 'support' && normalized.trend_role !== 'resistance')) {
      throw new Error('Enter two distinct anchors and select a trend role.')
    }
    if (normalized.t1 > normalized.t2) {
      const { t1, p1, t2, p2 } = normalized
      Object.assign(normalized, { t1: t2, p1: p2, t2: t1, p2: p1 })
    }
    normalized.low = Math.min(normalized.p1!, normalized.p2!)
    normalized.high = Math.max(normalized.p1!, normalized.p2!)
  } else {
    Object.assign(normalized, { trend_role: null, t1: undefined, p1: undefined, t2: undefined, p2: undefined })
  }
  if (!boundsAt(normalized, normalized.t1 ?? 0)) throw new Error('Enter finite positive prices and ordered bounds.')
  return normalized
}

export function demoRevision(level: SavedLevel, previous?: SavedLevel): SavedLevel {
  if (!previous) return { ...level, revision: 1 }
  return { ...level, revision: revise(previous, level, initialState(previous, 0), 0).level.revision }
}
