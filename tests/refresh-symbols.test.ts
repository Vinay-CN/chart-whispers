import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildSymbolRows } from '../scripts/refresh-symbols'

const fixture = (name: string) => readFile(resolve('tests/fixtures/symbols', name), 'utf8')

describe('local symbol refresh parser', () => {
  it('parses BOM, whitespace, quoted commas, indexes, monthly lots and codex overrides', async () => {
    const [fno, nifty, overrides] = await Promise.all([
      fixture('nifty-fno-small.csv'),
      fixture('nifty500-small.csv'),
      fixture('sector-overrides-small.csv'),
    ])
    const rows = buildSymbolRows(`\uFEFF${fno}`, nifty, overrides, new Date(Date.UTC(2026, 11, 17)))

    expect(rows).toEqual([
      {
        symbol: 'BANKNIFTY',
        name: 'Nifty Bank',
        instrument_type: 'index',
        sector: 'Index',
        lot_size: 30,
        lot_size_next: 30,
        angel_token: '',
      },
      {
        symbol: 'EXAMPLE',
        name: 'Example Holdings, Ltd.',
        instrument_type: 'stock',
        sector: 'Industrials',
        lot_size: 45,
        lot_size_next: 50,
        angel_token: '',
      },
      {
        symbol: 'SMALLFIN',
        name: 'Small Finance Bank',
        instrument_type: 'stock',
        sector: 'Financial Services',
        lot_size: 100,
        lot_size_next: '',
        angel_token: '',
      },
    ])
  })

  it('rejects duplicate symbols', async () => {
    const [fno, nifty, overrides] = await Promise.all([
      fixture('nifty-fno-small.csv'),
      fixture('nifty500-small.csv'),
      fixture('sector-overrides-small.csv'),
    ])
    const duplicate = `${fno}\n\"Another Example\",https://example.test/duplicate,EXAMPLE,40,40,40`
    expect(() => buildSymbolRows(duplicate, nifty, overrides, new Date(Date.UTC(2026, 11, 17))))
      .toThrow('Duplicate symbol in F&O source: EXAMPLE.')
  })

  it('rejects missing sectors and nonpositive lot sizes', async () => {
    const [fno, nifty] = await Promise.all([
      fixture('nifty-fno-small.csv'),
      fixture('nifty500-small.csv'),
    ])
    const overrides = await fixture('sector-overrides-small.csv')
    expect(() => buildSymbolRows(fno, nifty, 'symbol,sector,source\n', new Date(Date.UTC(2026, 11, 17))))
      .toThrow('Missing sector for SMALLFIN; add it to data/sector_overrides.csv.')
    expect(() => buildSymbolRows(fno.replace('"45"', '"0"'), nifty, overrides, new Date(Date.UTC(2026, 11, 17))))
      .toThrow('EXAMPLE has invalid Dec 2026 lot size: 0.')
  })
})
