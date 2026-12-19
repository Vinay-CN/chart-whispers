import { acceptQuote, atr, boundsAt, positive, rankStocks, scan, type Timeframe } from '../core'
import { toCoreQuote } from '../providers/types'
import type { WorkspaceData } from '../db/levels'
import type { MarketSnapshot } from './market'
import { timeframeLabel, type Instrument, type SavedLevel } from './model'

export const statuses = {
  near_support: 'Near support', near_resistance: 'Near resistance', in_zone: 'In zone',
  broke_out_today: 'Broke out today', broke_down_today: 'Broke down today',
}
export type ScanFilters = {
  mode: WorkspaceData['distanceMode']
  status: keyof typeof statuses | ''
  sectors: string[]
  limitEnabled: boolean
  max: number
}

export const defaultFilters: ScanFilters = { mode: 'percent', status: '', sectors: [], limitEnabled: false, max: 5 }
export const levelSeries = (levels: readonly SavedLevel[]) =>
  levels.filter(level => level.active).map(level => level.symbol + ':' + timeframeLabel(level.timeframe))

export function scanRows(levels: readonly SavedLevel[], catalog: Instrument[], market: MarketSnapshot | null,
  now: number, mode: ScanFilters['mode'], threshold: number) {
  const groups = new Map<string, SavedLevel[]>()
  for (const level of levels) {
    if (!level.active) continue
    const existing = groups.get(level.symbol)
    if (existing) existing.push(level)
    else groups.set(level.symbol, [level])
  }
  return rankStocks(catalog.flatMap(instrument => {
    const levels = groups.get(instrument.symbol)
    if (!levels) return []
    const raw = market?.quotes[instrument.symbol]
    const quote = raw ? toCoreQuote(raw) : null
    const barsFor = (tf: Timeframe) => market?.candles[instrument.symbol + ':' + timeframeLabel(tf)] ?? []
    const frames = [...new Set(levels.map(level => timeframeLabel(level.timeframe)))]
    const candles = frames.flatMap(barsFor)
    const atrs = mode === 'atr' ? new Map(frames.map(tf => {
      const key = instrument.symbol + ':' + tf
      return [tf, market?.atrBySeries ? market.atrBySeries[key] ?? null : atr(barsFor(tf), tf, now, 14, market?.calendar)]
    })) : null
    const result = scan(levels, quote, candles, now, threshold,
      atrs ? tf => atrs.get(timeframeLabel(tf)) ?? null : undefined, market?.calendar)
    const chip = result.filters.broke_out_today ? 'Broke out' : result.filters.broke_down_today ? 'Broke down' :
      result.filters.in_zone ? 'In zone' : result.approaching ? 'Approaching' : 'Watching'
    const accepted = acceptQuote(quote, now, undefined, market?.calendar)
    const close = market?.isOpen === false ? market.closedPrices?.[instrument.symbol] : undefined
    const level = levels.find(level => level.id === result.nearest?.id)
    const bounds = accepted && level ? boundsAt(level, accepted.at) : null
    const change = accepted && raw?.previousClose !== undefined && positive(raw.previousClose)
      ? (accepted.price / raw.previousClose - 1) * 100 : undefined
    return {
      ...instrument, levels, result, chip: market?.isOpen === false ? 'Market closed' : chip, distance: result.nearest?.distance ?? Infinity,
      futuresOi: market?.futuresOi?.[instrument.symbol],
      level, change, price: accepted?.price ?? close?.price, quoteAt: accepted?.at ?? close?.at, expiry: market?.expiry[instrument.symbol],
      side: bounds && accepted ? accepted.price > bounds.high ? 'up' : accepted.price < bounds.low ? 'down' : 'flat' : 'flat',
    }
  }))
}

export type ScanRow = ReturnType<typeof scanRows>[number]

export function filterRows(rows: ScanRow[], filters: ScanFilters) {
  return rows.filter(row => (!filters.status || row.result.filters[filters.status]) &&
    (!filters.sectors.length || filters.sectors.includes(row.sector)) &&
    (!filters.limitEnabled || row.distance <= filters.max))
}
