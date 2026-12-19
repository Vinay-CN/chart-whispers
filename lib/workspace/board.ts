import type { Layout, LayoutItem } from 'react-grid-layout'
import { freshOi, positive, referenceSnapshot, sessionDate, type Calendar } from '../core'
import type { Candle } from '../providers/types'
import { timeframes } from './model'
import { defaultFilters, statuses, type ScanFilters } from './scan'

export const presets = { '2x2': 2, '3x3': 3, '4x4': 4, free: 4 } as const
export const chartLimit = 16
export type Preset = keyof typeof presets
export type Frame = typeof timeframes[number]
export type ChartOverlays = Overlays & { periods?: boolean }
export type Overlays = { previousDay: boolean; pivots: boolean; oi: boolean }
export type BoardFilters = ScanFilters & { timeframe: Frame; group: boolean; preset: Preset; overlays: Overlays }
export type BoardLayouts = Record<string, Layout>
export type Board = { id: string; name: string; filters: BoardFilters; layout: BoardLayouts }
export type OiResult =
  | { status: 'ok'; call: number | null; put: number | null; expiry: string; capturedAt: number }
  | { status: 'unavailable' | 'not_supported' }

export const boardDefaults: BoardFilters = {
  ...defaultFilters, timeframe: '15m', group: false, preset: '2x2',
  overlays: { previousDay: true, pivots: false, oi: false },
}

export const demoBoards: Board[] = [
  { id: 'demo-morning', name: 'Morning watch', filters: { ...boardDefaults, preset: '3x3', group: true,
    overlays: { ...boardDefaults.overlays, previousDay: false } }, layout: {} },
  { id: 'demo-overview', name: 'Market overview', filters: boardDefaults, layout: {} },
  { id: 'demo-support', name: 'Near support', filters: { ...boardDefaults, status: 'near_support' }, layout: {} },
]

export function readFilters(value: unknown, fallback: BoardFilters = boardDefaults): BoardFilters {
  if (!value || typeof value !== 'object') return fallback
  const raw = value as Partial<BoardFilters>
  return {
    mode: raw.mode === 'atr' ? 'atr' : raw.mode === 'percent' ? 'percent' : fallback.mode,
    status: raw.status && Object.hasOwn(statuses, raw.status) ? raw.status : '',
    sectors: Array.isArray(raw.sectors) ? raw.sectors.filter(sector => typeof sector === 'string') : [],
    limitEnabled: raw.limitEnabled === true,
    max: typeof raw.max === 'number' && Number.isFinite(raw.max) ? Math.min(20, Math.max(0, raw.max)) : fallback.max,
    timeframe: raw.timeframe && timeframes.includes(raw.timeframe) ? raw.timeframe : fallback.timeframe,
    group: raw.group === true,
    preset: raw.preset && Object.hasOwn(presets, raw.preset) ? raw.preset : fallback.preset,
    overlays: {
      previousDay: raw.overlays?.previousDay ?? fallback.overlays.previousDay,
      pivots: raw.overlays?.pivots === true,
      oi: raw.overlays?.oi === true,
    },
  }
}

export function layoutKey(preset: Preset, symbols: string[], sector: string | null) {
  return JSON.stringify([preset, sector, [...symbols].sort()])
}

export function layoutFor(symbols: string[], preset: Preset, saved?: Layout): Layout {
  const columns = presets[preset]
  const width = 12 / columns
  const initial: LayoutItem[] = symbols.map((i, index) => ({
    i, x: (index % columns) * width, y: Math.floor(index / columns) * 4,
    w: width, h: 4, minW: 3, minH: 3, maxH: 24,
  }))
  if (!Array.isArray(saved) || saved.length !== symbols.length ||
    new Set(saved.map(item => item?.i)).size !== symbols.length) return initial
  const bySymbol = new Map(saved.map(item => [item?.i, item]))
  const items = initial.map(item => bySymbol.get(item.i))
  if (!items.every((item): item is LayoutItem => !!item &&
    [item.x, item.y, item.w, item.h].every(Number.isSafeInteger) && item.x >= 0 && item.y >= 0 && item.y <= 256 &&
    item.w >= 3 && item.x + item.w <= 12 && item.h >= 3 && item.h <= 24)) return initial
  return items.map(({ i, x, y, w, h }) => ({ i, x, y, w, h, minW: 3, minH: 3, maxH: 24 }))
}

export type ReferenceLine = {
  label: string
  price: number
  kind: 'day' | 'period' | 'pivot' | 'oi'
  role?: 'support' | 'resistance'
}

// API snapshots are immutable. Release the entry with its bars and invalidate it on IST date changes.
const referenceCache = new WeakMap<readonly Candle[], {
  date: string; calendar?: Calendar; snapshot: ReturnType<typeof referenceSnapshot>
}>()

export function dailyReferences(daily: readonly Candle[], now: number, calendar?: Calendar) {
  const date = sessionDate(now)
  const cached = referenceCache.get(daily)
  if (cached?.date === date && cached.calendar === calendar) return cached.snapshot
  const snapshot = referenceSnapshot(daily, now, calendar)
  referenceCache.set(daily, { date, calendar, snapshot })
  return snapshot
}

export function referenceLines(daily: readonly Candle[], now: number, overlays: ChartOverlays, oi?: OiResult, calendar?: Calendar) {
  const lines: ReferenceLine[] = []
  const ref = (overlays.previousDay || overlays.periods || overlays.pivots) && now > 0 && dailyReferences(daily, now, calendar).values
  if (ref && overlays.previousDay && ref.previousDay) {
    lines.push({ label: 'PDH', price: ref.previousDay.high, kind: 'day', role: 'resistance' },
      { label: 'PDL', price: ref.previousDay.low, kind: 'day', role: 'support' })
  }
  if (ref && overlays.periods) {
    if (ref.previousWeek) lines.push(
      { label: 'Weekly high', price: ref.previousWeek.high, kind: 'period', role: 'resistance' },
      { label: 'Weekly low', price: ref.previousWeek.low, kind: 'period', role: 'support' })
    if (ref.previousMonth) lines.push(
      { label: 'Monthly high', price: ref.previousMonth.high, kind: 'period', role: 'resistance' },
      { label: 'Monthly low', price: ref.previousMonth.low, kind: 'period', role: 'support' })
  }
  if (ref && overlays.pivots && ref.pivots && ref.cpr) {
    for (const [label, price] of Object.entries(ref.pivots)) lines.push({
      label: label === 'pivot' ? 'Pivot' : label.toUpperCase(), price, kind: 'pivot',
      role: label.startsWith('s') ? 'support' : label.startsWith('r') ? 'resistance' : undefined,
    })
    lines.push({ label: 'CPR low', price: ref.cpr.bottom, kind: 'pivot' }, { label: 'CPR high', price: ref.cpr.top, kind: 'pivot' })
  }
  if (overlays.oi && oi?.status === 'ok' && freshOi(oi, now)) {
    if (oi.call !== null) lines.push({ label: 'Call OI', price: oi.call, kind: 'oi', role: 'resistance' })
    if (oi.put !== null) lines.push({ label: 'Put OI', price: oi.put, kind: 'oi', role: 'support' })
  }
  return lines.filter(line => positive(line.price))
}
