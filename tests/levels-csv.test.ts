import { expect, it } from 'vitest'
import { exportLevels, importLevels } from '../lib/workspace/csv'
import type { Instrument, SavedLevel } from '../lib/workspace/model'

const catalog: Instrument[] = [{ symbol: 'NIFTY', name: 'Nifty 50', lot: 65, type: 'index', sector: 'Index' }]
const sample: SavedLevel = {
  id: 'old', symbol: 'NIFTY', revision: 5, low: 100, high: 103, kind: 'trendline', trend_role: 'resistance',
  label: 'Archived, "R1"', timeframe: '1W', notes: '=1+1\nWatch list', tags: ['test', 'stock, index'],
  active: false, t1: 1_800_000_000_000, p1: 100, t2: 1_810_000_000_000, p2: 103,
}
it('round trips trendlines, notes, tags and disabled status without reusing IDs', () => {
  const csv = exportLevels([sample])
  expect(csv).toContain("'=1+1")
  const [copy] = importLevels(csv, catalog)
  expect(copy).toEqual({ ...sample, id: copy.id, revision: 1 })
  expect(copy.id).not.toBe(sample.id)
})
it('rejects invalid rows with a row number', () => {
  expect(() => importLevels(exportLevels([sample, { ...sample, symbol: 'UNKNOWN' }]), catalog)).toThrow('CSV row 3')
})
