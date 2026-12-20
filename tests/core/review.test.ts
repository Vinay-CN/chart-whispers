import { describe, expect, it } from 'vitest'
import {
  applyDemoReview, exportReview, parseReview, reviewChanges, reviewRows, swingLevels,
} from '../../lib/core/review'
import type { Instrument, SavedLevel } from '../../lib/workspace/model'

const now = Date.parse('2026-12-17T10:30:00+05:30')
const today = new Date(now).toISOString()
const catalog: Instrument[] = ['RELIANCE', 'M&M', 'ABB'].map(symbol => ({ symbol, name: symbol, sector: 'Example', type: 'stock', lot: 50 }))
const first: SavedLevel = {
  symbol: 'RELIANCE', label: 'S1', id: 'a', revision: 5, low: 100, high: 110, kind: 'support', active: true,
  timeframe: '15m', tags: ['Test'], notes: 'Keep me', lastReviewedAt: '2026-12-16T18:29:00Z',
}
const levels: SavedLevel[] = [
  first, { ...first, id: 'b', label: 'R1', kind: 'resistance', low: 130, high: 130, lastReviewedAt: today },
  { ...first, id: 'c', timeframe: '1d' }, { ...first, id: 'd', active: false },
  { ...first, id: 'e', symbol: 'M&M', lastReviewedAt: '2026-12-16T18:30:00Z' },
]
const rows = reviewRows(catalog, levels, '15m', now)
const ids = ['new']
describe('carry-over and daily review', () => {
  it('uses India dates, only the selected timeframe and all active levels in progress', () => {
    expect(rows.map(r => [r.symbol, r.status])).toEqual([['RELIANCE', 'pending'], ['M&M', 'reviewed'], ['ABB', 'empty']])
    expect(rows[0].levels.map(l => l.id)).toEqual(['a', 'b'])
    expect(reviewRows(catalog, levels, '1D', now)[0].levels[0].id).toBe('c')
    expect(reviewRows(catalog, levels, '15m', now + 86400000)[1].status).toBe('pending')
  })
  it('marks a whole row reviewed and applies inserts and edits without replacing notes, ids or inactive levels', () => {
    const changes = reviewChanges(rows, { RELIANCE: { S1: '95–99', S2: '85' } })
    const next = applyDemoReview(levels, changes, today, ids)
    expect(next).toHaveLength(6)
    expect(next[0]).toMatchObject({ ...first, revision: 6, low: 95, high: 99, lastReviewedAt: today })
    expect(next[1]).toEqual(levels[1])
    expect(next.slice(2, 5)).toEqual(levels.slice(2))
    expect(next[5]).toMatchObject({ id: 'new', low: 85, high: 85, label: 'S2', kind: 'support', revision: 1 })
    expect(reviewRows(catalog, next, '15m', now)[0].status).toBe('reviewed')
    expect(first.revision).toBe(5)
  })
  it('marks unchanged custom levels without editing geometry or revision', () => {
    const custom = { ...first, label: 'Floor' }
    const list = reviewRows(catalog, [custom], '15m', now)
    const next = applyDemoReview([custom], reviewChanges(list, { RELIANCE: {} }), today, ids)
    expect(next).toEqual([{ ...custom, lastReviewedAt: today }])
  })
  it('rejects conflicting batches and keeps notes from a concurrent cosmetic change', () => {
    const changes = reviewChanges(rows, { RELIANCE: { S1: '97', S2: '90' } })
    for (const latest of [
      levels.slice(1), [{ ...first, revision: 6 }, ...levels.slice(1)], [{ ...first, active: false }, ...levels.slice(1)],
      [...levels, { ...first, id: 'z', label: 'S2' }],
    ]) expect(() => applyDemoReview(latest, changes, today, ids)).toThrow(/changed/)
    expect(applyDemoReview([{ ...first, notes: 'updated' }, ...levels.slice(1)], changes, today, ids)[0].notes).toBe('updated')
  })
  it('protects duplicates, opposite kinds and trendlines from grid replacement', () => {
    for (const conflict of [[first, { ...first, id: 'z' }], [{ ...first, kind: 'trendline' as const }],
      [{ ...first, kind: 'resistance' as const }]]) {
      const list = reviewRows(catalog, conflict, '15m', now)
      expect(() => reviewChanges(list, { RELIANCE: { S1: '120' } })).toThrow(/Levels/)
    }
  })
})
describe('review paste', () => {
  it('accepts reordered CSV and Indian prices, skips blanks, shows current and proposed bounds', () => {
    const values = parseReview('\uFEFFSymbol,R2,s1,R1\r\nreliance,"₹1,23,456.50",,150-155', rows)
    expect(values).toEqual({ RELIANCE: { R2: '123456.5', R1: '150–155' } })
    expect(reviewChanges(rows, values).find(edit => edit.label === 'R1')).toMatchObject({
      previous: { low: 130, high: 130 }, low: 150, high: 155,
    })
  })
  it('parses NSE labels, free text, grouped numbers and positional prices', () => {
    expect(parseReview('NSE:reliance S1: ₹1,240.50 S2 = 1,190; R1 1350\nM&M 100 95 120 140', rows))
      .toEqual({ RELIANCE: { S1: '1240.5', S2: '1190', R1: '1350' }, 'M&M': { S1: '100', S2: '95', R1: '120', R2: '140' } })
  })
  it('anchors symbol-free Sheets ranges to the focused cell without shifting blanks', () => {
    expect(parseReview('97\t\t160\n98\t125\t150', rows, { row: 0, column: 1 }))
      .toEqual({ RELIANCE: { S2: '97', R2: '160' }, 'M&M': { S2: '98', R1: '125', R2: '150' } })
    expect(() => parseReview('97\t160', rows, { row: 0, column: 3 })).toThrow()
    expect(() => parseReview('97\n98', rows, { row: 2, column: 0 })).toThrow()
  })
  it('round trips the review sheet without losing zones or creating blank rows', () => {
    expect(parseReview(exportReview(rows), rows)).toEqual({ RELIANCE: { S1: '100–110', R1: '130' }, 'M&M': { S1: '100–110' } })
  })
  it.each(['BAD 100', 'RELIANCE 1 2 3 4 5', 'ABB S1 0', 'M&M R1=Infinity', 'M&M S2: 101-99',
    'ABB S1 1 S1 2', 'ABB S1 1\nABB S1 2', 'ABB,=SUM(1)', 'ABB\t12,34', 'M&M -3', 'ABB S3 125', 'Symbol,S1,S3\nABB,120,120'])
  ('rejects bad or ambiguous data %s', text => expect(() => parseReview(text, rows)).toThrow())
})
it('uses the most recent strict swing with two completed neighbours on either side', () => {
  const bars = [10, 11, 13, 11, 9, 11, 14, 11, 10].map((price, i) => ({
    closeAt: now - (8 - i) * 300000, timeframe: '5m' as const, complete: true, high: price + 1, low: price - 1, close: price,
  }))
  expect(swingLevels(bars, '5m', now)).toEqual({ high: 15, low: 8 })
  bars[8].complete = false
  expect(swingLevels(bars, '5m', now)).toEqual({ high: 14, low: 8 })
  expect(swingLevels(bars, '15m', now)).toEqual({ high: null, low: null })
})
