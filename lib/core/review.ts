import { parse } from 'csv-parse/browser/esm/sync'
import { initialState, revise } from './alerts'
import { completed, positive, sessionDate, type Calendar, type Candle, type Timeframe } from './session'
import type { Instrument, SavedLevel } from '../workspace/model'

export const slots = ['S1', 'S2', 'R1', 'R2'] as const
export type Slot = typeof slots[number]
export type ReviewValues = Record<string, Partial<Record<Slot, string>>>
export type ReviewRow = Instrument & {
  timeframe: Timeframe
  levels: SavedLevel[]
  status: 'pending' | 'reviewed' | 'empty'
  cells: Record<Slot, SavedLevel | 'locked' | undefined>
}
export type ReviewChange = Pick<SavedLevel, 'symbol' | 'label' | 'kind' | 'low' | 'high' | 'timeframe'> & {
  previous?: SavedLevel
}
export const reviewPrice = ({ low, high }: { low: number; high: number }) =>
  low === high ? String(low) : low + '–' + high
const side = (slot: Slot) => slot.startsWith('S') ? 'support' : 'resistance'
const matches = (level: SavedLevel, label: string) => level.label.trim().toUpperCase() === label

/** Carry active levels forward in place, including custom and non-griddable ones. */
export function reviewRows(catalog: readonly Instrument[], levels: readonly SavedLevel[], timeframe: Timeframe, now: number): ReviewRow[] {
  const date = sessionDate(now)
  const bySymbol = new Map<string, SavedLevel[]>()
  for (const level of levels) {
    if (!level.active || level.timeframe.toLowerCase() !== timeframe.toLowerCase()) continue
    const grouped = bySymbol.get(level.symbol) ?? []
    grouped.push(level)
    bySymbol.set(level.symbol, grouped)
  }
  return catalog.map((instrument): ReviewRow => {
    const levels = bySymbol.get(instrument.symbol) ?? []
    const reviewed = levels.every(level => level.lastReviewedAt && sessionDate(Date.parse(level.lastReviewedAt)) === date)
    const cells = {} as ReviewRow['cells']
    for (const slot of slots) {
      const matching = levels.filter(level => matches(level, slot))
      cells[slot] = matching.length > 1 || (matching[0] && matching[0].kind !== side(slot)) ? 'locked' : matching[0]
    }
    return { ...instrument, levels, cells, timeframe, status: !levels.length ? 'empty' : reviewed ? 'reviewed' : 'pending' }
  }).sort((a, b) => Number(!a.levels.length) - Number(!b.levels.length))
}

function bounds(raw: string) {
  const parts = raw.trim().split(/\s*[-–—]\s*/)
  const prices = parts.map(part => {
    const text = part.replace(/^₹\s*/, '')
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d+)?$/.test(text)) return NaN
    return Number(text.replaceAll(',', ''))
  })
  const [low, high = low] = prices
  if (prices.length > 2 || !positive(low) || !positive(high) || low > high) {
    throw new Error('Use a positive price or an ordered range like 1400–1410.')
  }
  return { low, high }
}

export function exportReview(rows: ReviewRow[]) {
  return [['Symbol', ...slots], ...rows.map(row => [row.symbol, ...slots.map(slot => {
    const cell = row.cells[slot]
    return !cell || cell === 'locked' ? '' : reviewPrice(cell)
  })])].map(row => row.join(',')).join('\r\n') + '\r\n'
}

/** Explicit symbols address catalog rows. A bare rectangle is relative to the focused grid cell. */
export function parseReview(text: string, rows: ReviewRow[], origin?: { row: number; column: number }): ReviewValues {
  if (text.length > 1_000_000) throw new Error('Use a sheet smaller than 1 MB.')
  const catalog = new Set(rows.map(row => row.symbol))
  const edits: ReviewValues = {}
  let columns: Slot[] | undefined
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n?|\n/)
  for (const [index, raw] of lines.entries()) {
    if (!raw.trim()) continue
    try {
      function add(symbol: string, slot: Slot, value: string) {
        if (!catalog.has(symbol)) throw new Error('Unknown symbol ' + symbol + '.')
        if (!slot) throw new Error('Too many columns.')
        if (!value.trim()) return
        const cells = edits[symbol] ??= {}
        if (cells[slot] !== undefined) throw new Error('Repeated ' + symbol + ' ' + slot + '.')
        cells[slot] = reviewPrice(bounds(value))
      }
      const line = raw.toUpperCase().replace(/^\s*NSE:\s*/, '')
      const tagged = line.match(/^\s*([^\s,:;|]+)[\s,:;|]+([SR][12]\b.*)$/)
      if (tagged && !['SYMBOL', 'TICKER'].includes(tagged[1])) {
        for (const entry of tagged[2].split(/[\s,;|]+(?=[SR][12]\b)/)) {
          add(tagged[1], entry.slice(0, 2) as Slot, entry.slice(2).replace(/^\s*[:=]?\s*/, ''))
        }
        continue
      }
      const delimiter = ['\t', ';', '|', ','].find(value => line.includes(value))
      const values: string[] = delimiter ? parse(line, { delimiter, trim: true })[0] : line.trim().split(/\s+/)
      if (['SYMBOL', 'TICKER'].includes(values[0])) {
        const labels = values.slice(1) as Slot[]
        if (columns || !labels.length || new Set(labels).size !== labels.length || labels.some(s => !slots.includes(s))) {
          throw new Error('Expected Symbol and unique S1, S2, R1 or R2 columns.')
        }
        columns = labels
        continue
      }
      const relative = origin && !columns && !catalog.has(values[0]) && !/[A-Z]/.test(values[0])
      const symbol = relative ? rows[origin.row + index]?.symbol : values.shift()
      if (!symbol || !catalog.has(symbol)) throw new Error('Unknown symbol or row outside the grid.')
      if (!values.length) throw new Error('Missing level values.')
      values.forEach((value, column) => add(symbol, (columns ?? slots)[column + (relative ? origin.column : 0)], value))
    } catch (error) {
      throw new Error('Row ' + (index + 1) + ' — ' + (error instanceof Error ? error.message : 'Invalid data.'))
    }
  }
  if (!Object.keys(edits).length) throw new Error('Paste at least one price.')
  return edits
}

/** Each saved symbol is explicitly reviewed as a whole, even when only one cell was edited. */
export function reviewChanges(rows: ReviewRow[], edits: ReviewValues): ReviewChange[] {
  const catalog = new Map(rows.map(row => [row.symbol, row]))
  const changes: ReviewChange[] = []
  for (const [symbol, cells] of Object.entries(edits)) {
    const row = catalog.get(symbol)
    if (!row) throw new Error('Unknown symbol ' + symbol + '.')
    const covered = new Set<string>()
    for (const slot of slots) {
      const value = cells[slot]
      if (value === undefined) continue
      const previous = row.cells[slot]
      if (previous === 'locked') throw new Error(symbol + ' ' + slot + ' must be edited in Levels.')
      if (previous) covered.add(previous.id)
      try {
        changes.push({ symbol, timeframe: row.timeframe, label: slot, kind: side(slot), previous, ...bounds(value) })
      } catch {
        throw new Error(symbol + ' ' + slot + ' — enter a price or zone. Delete levels in Levels.')
      }
    }
    for (const previous of row.levels) {
      if (!covered.has(previous.id)) {
        const { label, kind, low, high, timeframe } = previous
        changes.push({ symbol, label, kind, low, high, timeframe, previous })
      }
    }
  }
  return changes
}

export function applyDemoReview(levels: SavedLevel[], changes: ReviewChange[], at: string, ids: string[]) {
  const current = new Map(levels.map(level => [level.id, level]))
  let insert = 0
  const conflict = 'Levels changed on another device. Reload and review the new values.'
  for (const { previous, ...edit } of changes) {
    if (!previous) {
      if (levels.some(level => level.active && level.symbol === edit.symbol && matches(level, edit.label) &&
        level.timeframe.toLowerCase() === edit.timeframe.toLowerCase())) throw new Error(conflict)
      const id = ids[insert++]
      current.set(id, { ...edit, id, active: true, tags: [], notes: '', revision: 1, createdAt: at, lastReviewedAt: at })
      continue
    }
    const saved = current.get(previous.id)
    if (!saved?.active || saved.revision !== previous.revision || saved.symbol !== previous.symbol || saved.label !== previous.label) {
      throw new Error(conflict)
    }
    const next = { ...saved, low: edit.low, high: edit.high, lastReviewedAt: at }
    const time = Date.parse(at)
    current.set(saved.id, { ...next, revision: revise(saved, next, initialState(saved, time), time).level.revision })
  }
  return [...current.values()]
}

/** A swing requires two strictly lower highs (or higher lows) on both sides. */
export function swingLevels(bars: readonly Candle[], timeframe: Timeframe, now: number, calendar?: Calendar) {
  const completedBars = bars.filter(bar => completed(bar, timeframe, now, calendar)).sort((a, b) => a.closeAt - b.closeAt)
  let high: number | null = null
  let low: number | null = null
  for (let i = completedBars.length - 3; i >= 2 && (!high || !low); i--) {
    const bar = completedBars[i]
    const neighbours = [-2, -1, 1, 2].map(offset => completedBars[i + offset])
    if (!high && neighbours.every(n => n.high < bar.high)) high = bar.high
    if (!low && neighbours.every(n => n.low > bar.low)) low = bar.low
  }
  return { high, low }
}
