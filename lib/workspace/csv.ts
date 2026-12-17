import { parse } from 'csv-parse/browser/esm/sync'
import type { SavedLevel } from './model'
import { normalizeLevel, type Instrument } from './model'

const columns = ['symbol', 'label', 'kind', 'trend_role', 'timeframe', 'low', 'high',
  't1', 'p1', 't2', 'p2', 'notes', 'tags', 'active'] as const
const csvCell = (value: unknown) => {
  const raw = String(value ?? '')
  const safe = /^[\s]*[=+\-@\t\r]/.test(raw) || raw.startsWith("'") ? "'" + raw : raw
  return '"' + safe.replaceAll('"', '""') + '"'
}
const decode = (value: string | undefined) => value?.startsWith("'") ? value.slice(1) : value ?? ''

export function exportLevels(levels: readonly SavedLevel[]) {
  return [columns.join(','), ...levels.map(level => columns.map(column => csvCell(
    column === 'tags' ? JSON.stringify(level.tags) :
    column === 't1' || column === 't2' ? level[column] === undefined ? '' : new Date(level[column]).toISOString() :
    level[column],
  )).join(','))].join('\r\n') + '\r\n'
}

export function importLevels(csv: string, catalog: readonly Instrument[]) {
  const rows = parse(csv, { bom: true, columns: true, trim: true, skip_empty_lines: true }) as Record<string, string>[]
  if (!rows.length || rows.length > 500) throw new Error('Choose a CSV with 1 to 500 levels.')
  return rows.map((row, index) => {
    try {
      const text = (key: string) => decode(row[key])
      const tags: unknown = text('tags') ? JSON.parse(text('tags')) : []
      if (!Array.isArray(tags) || !tags.every(tag => typeof tag === 'string')) throw new Error('Tags must be a JSON array of strings.')
      if (text('active') && !['true', 'false'].includes(text('active'))) throw new Error('Active must be true or false.')
      return normalizeLevel({
        id: crypto.randomUUID(), revision: 1, symbol: text('symbol').toUpperCase(), label: text('label'),
        kind: text('kind') as SavedLevel['kind'], trend_role: (text('trend_role') || null) as SavedLevel['trend_role'],
        timeframe: text('timeframe') as SavedLevel['timeframe'], low: Number(text('low')), high: Number(text('high') || text('low')),
        t1: text('t1') ? Date.parse(text('t1')) : undefined, t2: text('t2') ? Date.parse(text('t2')) : undefined,
        p1: text('p1') ? Number(text('p1')) : undefined, p2: text('p2') ? Number(text('p2')) : undefined,
        notes: text('notes'), tags, active: text('active') !== 'false',
      }, catalog)
    } catch (error) {
      throw new Error('CSV row ' + (index + 2) + ' — ' + (error instanceof Error ? error.message : 'Invalid level'))
    }
  })
}
