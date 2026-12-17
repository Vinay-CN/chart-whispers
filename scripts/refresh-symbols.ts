import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parse } from 'csv-parse/sync'

const sourceAsOf = new Date(Date.UTC(2026, 11, 17))
const indexSymbols = new Set(['BANKNIFTY', 'FINNIFTY', 'MIDCPNIFTY', 'NIFTY', 'NIFTYFPI', 'NIFTYNXT50'])
const outputColumns = [
  'symbol', 'name', 'instrument_type', 'sector', 'lot_size', 'lot_size_next', 'angel_token',
] as const

export type SymbolRow = {
  symbol: string
  name: string
  instrument_type: 'index' | 'stock'
  sector: string
  lot_size: number
  lot_size_next: number | ''
  angel_token: string
}

type CsvRecord = Record<string, string>

function parseCsv(contents: string): CsvRecord[] {
  return parse(contents, {
    bom: true,
    columns: (headers: string[]) => headers.map((header) => header.trim()),
    skip_empty_lines: true,
    trim: true,
    relax_column_count: false,
  }) as CsvRecord[]
}

function getField(row: CsvRecord, headerPattern: RegExp): string | undefined {
  for (const [header, value] of Object.entries(row)) {
    if (headerPattern.test(header.trim())) {
      const cleanValue = value.trim()
      if (cleanValue) return cleanValue
    }
  }
  return undefined
}

function monthIndex(value: string): number | undefined {
  const normalized = value.trim().toLowerCase().slice(0, 3)
  const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
  const index = months.indexOf(normalized)
  return index < 0 ? undefined : index
}

function monthColumns(asOf: Date): { current: string; next: string } {
  const currentMonth = asOf.getUTCMonth()
  const currentYear = asOf.getUTCFullYear()
  const next = new Date(Date.UTC(currentYear, currentMonth + 1, 1))
  const monthName = (date: Date) => date.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })
  return {
    current: `${monthName(asOf)} ${currentYear}`,
    next: `${monthName(next)} ${next.getUTCFullYear()}`,
  }
}

function findLotColumn(headers: string[], monthYear: string): string | undefined {
  return headers.find((header) => {
    const match = /^lot\s*size\s*\(\s*([a-z]+)\s+(\d{4})\s*\)$/i.exec(header.trim())
    if (!match) return false
    return monthIndex(match[1]) === monthIndex(monthYear.split(' ')[0]) &&
      Number(match[2]) === Number(monthYear.split(' ')[1])
  })
}

function readPositiveInteger(value: string | undefined, symbol: string, column: string): number {
  const number = Number(value?.replaceAll(',', '').trim())
  if (!Number.isInteger(number) || number <= 0) {
    throw new Error(`${symbol} has invalid ${column} lot size: ${value ?? '(blank)'}.`)
  }
  return number
}

function readOptionalPositiveInteger(value: string | undefined, symbol: string, column: string): number | '' {
  const normalized = value?.replaceAll(',', '').trim()
  if (!normalized || normalized === '-') return ''
  return readPositiveInteger(normalized, symbol, column)
}

export function buildSymbolRows(
  fnoContents: string,
  niftyContents: string,
  overridesContents: string,
  asOf = sourceAsOf,
): SymbolRow[] {
  const fnoRows = parseCsv(fnoContents)
  const niftyRows = parseCsv(niftyContents)
  const overrideRows = parseCsv(overridesContents)
  if (!fnoRows.length) throw new Error('data/raw/niftyFnO.csv has no data rows.')
  if (!niftyRows.length) throw new Error('data/raw/ind_nifty500list.csv has no data rows.')

  const fnoHeaders = Object.keys(fnoRows[0])
  const companyHeader = fnoHeaders.find((header) => /^(all companies|company name)$/i.test(header.trim()))
  const symbolHeader = fnoHeaders.find((header) => /^symbol$/i.test(header.trim()))
  if (!companyHeader || !symbolHeader) {
    throw new Error('F&O CSV must contain company name (or All Companies) and Symbol columns.')
  }
  const { current, next } = monthColumns(asOf)
  const currentColumn = findLotColumn(fnoHeaders, current)
  const nextColumn = findLotColumn(fnoHeaders, next)
  if (!currentColumn || !nextColumn) {
    throw new Error(`F&O CSV must contain lot-size columns for ${current} and ${next}.`)
  }

  const niftyIndustryBySymbol = new Map<string, string>()
  const allowedIndustries = new Set<string>()
  for (const row of niftyRows) {
    const symbol = getField(row, /^symbol$/i)?.toUpperCase()
    const industry = getField(row, /^industry$/i)
    if (!symbol || !industry) continue
    const previousIndustry = niftyIndustryBySymbol.get(symbol)
    if (previousIndustry && previousIndustry !== industry) {
      throw new Error(`Nifty 500 file has conflicting industries for ${symbol}.`)
    }
    niftyIndustryBySymbol.set(symbol, industry)
    allowedIndustries.add(industry)
  }
  if (!niftyIndustryBySymbol.size) {
    throw new Error('Nifty 500 CSV must contain Symbol and Industry columns with data.')
  }

  const overrideBySymbol = new Map<string, string>()
  for (const row of overrideRows) {
    const symbol = getField(row, /^symbol$/i)?.toUpperCase()
    const sector = getField(row, /^sector$/i)
    const source = getField(row, /^source$/i)
    if (!symbol || !sector) continue
    if (source !== 'codex-assigned') {
      throw new Error(`Sector override for ${symbol} must use source=codex-assigned.`)
    }
    if (!allowedIndustries.has(sector)) {
      throw new Error(`Sector override for ${symbol} uses unknown Industry "${sector}".`)
    }
    overrideBySymbol.set(symbol, sector)
  }

  const seen = new Set<string>()
  const rows: SymbolRow[] = []
  for (const row of fnoRows) {
    const symbol = getField(row, /^symbol$/i)?.toUpperCase()
    const name = getField(row, /^(all companies|company name)$/i)
    if (!symbol || !name) throw new Error('Every F&O row must include a company name and Symbol.')
    if (seen.has(symbol)) throw new Error(`Duplicate symbol in F&O source: ${symbol}.`)
    seen.add(symbol)

    const isIndex = indexSymbols.has(symbol)
    const sector = isIndex ? 'Index' : (niftyIndustryBySymbol.get(symbol) ?? overrideBySymbol.get(symbol) ?? '')
    if (!sector) throw new Error(`Missing sector for ${symbol}; add it to data/sector_overrides.csv.`)
    rows.push({
      symbol,
      name,
      instrument_type: isIndex ? 'index' : 'stock',
      sector,
      lot_size: readPositiveInteger(row[currentColumn], symbol, current),
      lot_size_next: readOptionalPositiveInteger(row[nextColumn], symbol, next),
      angel_token: '',
    })
  }

  const missingOverrides = [...overrideBySymbol.keys()].filter((symbol) => !seen.has(symbol))
  if (missingOverrides.length) {
    throw new Error(`Sector overrides have symbols absent from the F&O source: ${missingOverrides.sort().join(', ')}.`)
  }
  if (rows.some((row) => !row.sector || !['index', 'stock'].includes(row.instrument_type))) {
    throw new Error('Symbol validation failed: every row must have an instrument type and sector.')
  }
  return rows
}

function escapeCsv(value: string | number): string {
  return `"${String(value).replaceAll('"', '""')}"`
}

async function main() {
  const [fnoContents, niftyContents, overridesContents] = await Promise.all([
    readFile(resolve('data/raw/niftyFnO.csv'), 'utf8'),
    readFile(resolve('data/raw/ind_nifty500list.csv'), 'utf8'),
    readFile(resolve('data/sector_overrides.csv'), 'utf8'),
  ])
  const rows = buildSymbolRows(fnoContents, niftyContents, overridesContents)
  const output = [
    outputColumns.join(','),
    ...rows.map((row) => outputColumns.map((column) => escapeCsv(row[column])).join(',')),
  ].join('\n') + '\n'
  await writeFile(resolve('data/fno_stocks.csv'), output)

  const stocks = rows.filter((row) => row.instrument_type === 'stock')
  const indices = rows.filter((row) => row.instrument_type === 'index')
  const assigned = rows.filter((row) => overrideRowsForSymbol(overridesContents, row.symbol))
  const unavailableNextLots = rows.filter((row) => row.lot_size_next === '').map((row) => row.symbol)
  const asOn = '17 Dec 2026'
  const sources = [
    '# Symbol data sources', '',
    `As on: ${asOn}`, '',
    '- F&O universe and monthly lot sizes: `data/raw/niftyFnO.csv`.',
    '- Stock industries: `data/raw/ind_nifty500list.csv` (Nifty 500, `Industry` column).',
    '- Non-Nifty 500 stock industries: `data/sector_overrides.csv` (`source=codex-assigned`).',
    '- Angel One token lookup: pending; `angel_token` is intentionally blank.', '',
    `Counts: ${stocks.length} stocks, ${indices.length} indices, ${rows.length} total symbols.`,
    `Codex-assigned sectors: ${assigned.length ? assigned.map((row) => `${row.symbol} → ${row.sector}`).join('; ') : 'none'}.`,
    `Next-month lot size marked unavailable by source: ${unavailableNextLots.length ? unavailableNextLots.join(', ') : 'none'}.`,
  ].join('\n') + '\n'
  await writeFile(resolve('data/SOURCES.md'), sources)
  console.log(`Wrote ${rows.length} symbols: ${stocks.length} stocks, ${indices.length} indices.`)
  console.log('Codex-assigned sectors:')
  if (assigned.length) {
    for (const row of assigned) console.log(`  ${row.symbol}: ${row.sector}`)
  } else {
    console.log('  none')
  }
}

function overrideRowsForSymbol(contents: string, symbol: string): boolean {
  return parseCsv(contents).some((row) => getField(row, /^symbol$/i)?.toUpperCase() === symbol)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Symbol refresh failed.')
    process.exitCode = 1
  })
}
