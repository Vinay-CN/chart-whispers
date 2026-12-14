import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildStocks, parseNifty500Csv, type AngelInstrument } from '../scripts/refresh-symbols'

const fixture = (name: string) => readFile(resolve('tests/fixtures/symbols', name), 'utf8')

describe('symbol refresh source parsing', () => {
  it('reports an HTML block page instead of exposing a low-level CSV parser error', () => {
    expect(() => parseNifty500Csv('<!DOCTYPE html><html><head><title>Denied</title></head></html>'))
      .toThrow(/Nifty Indices returned an HTML page[\s\S]*https:\/\/www\.niftyindices\.com[\s\S]*Download[\s\S]*in a browser/)
  })

  it('selects nearest-expiry stock futures and joins cash tokens and sectors', async () => {
    const [angelJson, niftyCsv, overridesCsv] = await Promise.all([
      fixture('angel-scrip-master.json'),
      fixture('nifty500.csv'),
      fixture('sector-overrides.csv'),
    ])

    const stocks = buildStocks(
      JSON.parse(angelJson) as AngelInstrument[],
      niftyCsv,
      overridesCsv,
      new Date('2026-12-01T00:00:00.000Z'),
    )

    expect(stocks).toEqual([
      { symbol: 'ALPHA', name: 'ALPHA', sector: 'Industrials', lot_size: 25, angel_token: '101' },
      { symbol: 'BETA', name: 'BETA', sector: 'Consumer Services', lot_size: 40, angel_token: '102' },
    ])
  })

  it('lists every sector gap clearly and does not return rows with blank sectors', async () => {
    const [angelJson, niftyCsv] = await Promise.all([
      fixture('angel-scrip-master.json'),
      fixture('nifty500.csv'),
    ])

    expect(() => buildStocks(
      JSON.parse(angelJson) as AngelInstrument[],
      niftyCsv,
      'symbol,sector\n',
      new Date('2026-12-01T00:00:00.000Z'),
    )).toThrow('Missing sectors for 1 F&O symbol(s): BETA. Add them to data/sector_overrides.csv (symbol,sector) and rerun.')
  })

  it('rejects an F&O symbol without a matching NSE cash -EQ token', async () => {
    const [angelJson, niftyCsv, overridesCsv] = await Promise.all([
      fixture('angel-scrip-master.json'),
      fixture('nifty500.csv'),
      fixture('sector-overrides.csv'),
    ])
    const instruments = (JSON.parse(angelJson) as AngelInstrument[]).filter((row) => row.name !== 'BETA' || row.exch_seg === 'NFO')

    expect(() => buildStocks(
      instruments,
      niftyCsv,
      overridesCsv,
      new Date('2026-12-01T00:00:00.000Z'),
    )).toThrow('No matching Angel One NSE cash -EQ instrument/token found for F&O symbol BETA.')
  })
})
