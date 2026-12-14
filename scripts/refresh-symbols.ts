import { execFile } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { promisify } from 'node:util'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parse } from 'csv-parse/sync'

export const angelMasterUrl =
  'https://margincalculator.angelone.in/OpenAPI_File/files/OpenAPIScripMaster.json'
export const nifty500Url =
  'https://www.niftyindices.com/Index_Constituent_Data/ind_nifty500list.csv'
const browserUserAgent =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const runFile = promisify(execFile)

export type AngelInstrument = {
  token?: string
  symbol?: string
  name?: string
  expiry?: string
  lotsize?: string
  instrumenttype?: string
  exch_seg?: string
}

export type Stock = {
  symbol: string
  name: string
  sector: string
  lot_size: number
  angel_token: string
}

type CsvRow = Record<string, string>

function parseCsv(contents: string): CsvRow[] {
  return parse(contents.replace(/^\uFEFF/, ''), {
    bom: true,
    columns: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
  }) as CsvRow[]
}

export function parseNifty500Csv(contents: string): CsvRow[] {
  if (/^\s*(?:<!doctype\s+html|<html\b)/i.test(contents)) {
    throw new Error(
      `Nifty Indices returned an HTML page instead of the constituents CSV (${nifty500Url}). ` +
      'The site may be blocking command-line downloads. Download the Nifty 500 constituents CSV in a browser, ' +
      'then run: npm run symbols:refresh -- --from-file <angel-scrip-master.json> <nifty500.csv>',
    )
  }
  const rows = parseCsv(contents)
  const headers = Object.keys(rows[0] ?? {}).map((header) => header.trim().toLowerCase())
  if (!headers.includes('symbol') || !headers.includes('industry')) {
    throw new Error(
      `Unexpected Nifty 500 CSV format from ${nifty500Url}: expected Symbol and Industry columns. ` +
      'Check the downloaded file and rerun with --from-file if necessary.',
    )
  }
  return rows
}

function field(row: CsvRow, expected: string): string | undefined {
  const key = Object.keys(row).find((column) => column.trim().toLowerCase() === expected.toLowerCase())
  const value = key ? row[key]?.trim() : undefined
  return value || undefined
}

function parseExpiry(value: string | undefined): Date | undefined {
  if (!value) return undefined
  const match = /^(\d{1,2})([A-Z]{3})(\d{4})$/i.exec(value.trim())
  if (!match) return undefined
  const month = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']
    .indexOf(match[2].toUpperCase())
  if (month < 0) return undefined
  const date = new Date(Date.UTC(Number(match[3]), month, Number(match[1])))
  if (date.getUTCDate() !== Number(match[1])) return undefined
  return date
}

function isSameOrAfterDay(left: Date, right: Date): boolean {
  return Date.UTC(left.getUTCFullYear(), left.getUTCMonth(), left.getUTCDate()) >=
    Date.UTC(right.getUTCFullYear(), right.getUTCMonth(), right.getUTCDate())
}

function parseOverrides(contents: string): Map<string, string> {
  const overrides = new Map<string, string>()
  for (const row of parseCsv(contents)) {
    const symbol = field(row, 'symbol')?.toUpperCase()
    const sector = field(row, 'sector')
    if (!symbol || !sector) continue
    overrides.set(symbol, sector)
  }
  return overrides
}

export function buildStocks(
  angelInstruments: AngelInstrument[],
  nifty500Csv: string,
  overridesCsv: string,
  asOf = new Date(),
): Stock[] {
  const eligibleFutures = angelInstruments.flatMap((instrument) => {
    if (instrument.exch_seg?.toUpperCase() !== 'NFO' || instrument.instrumenttype?.toUpperCase() !== 'FUTSTK') {
      return []
    }
    const symbol = instrument.name?.trim().toUpperCase()
    const expiry = parseExpiry(instrument.expiry)
    const lotSize = Number(instrument.lotsize)
    if (!symbol || !expiry || !isSameOrAfterDay(expiry, asOf) || !Number.isInteger(lotSize) || lotSize <= 0) {
      return []
    }
    return [{ symbol, expiry, lotSize }]
  })

  if (!eligibleFutures.length) {
    throw new Error('Angel One scrip master has no unexpired NFO FUTSTK contracts.')
  }

  const nearestExpiry = eligibleFutures.reduce(
    (nearest, contract) => contract.expiry < nearest ? contract.expiry : nearest,
    eligibleFutures[0].expiry,
  )
  const futureBySymbol = new Map<string, number>()
  for (const contract of eligibleFutures) {
    if (contract.expiry.getTime() !== nearestExpiry.getTime()) continue
    const previousLotSize = futureBySymbol.get(contract.symbol)
    if (previousLotSize !== undefined && previousLotSize !== contract.lotSize) {
      throw new Error(`Conflicting nearest-expiry lot sizes for ${contract.symbol}.`)
    }
    futureBySymbol.set(contract.symbol, contract.lotSize)
  }

  const tokenBySymbol = new Map<string, string>()
  for (const instrument of angelInstruments) {
    const segment = instrument.exch_seg?.toUpperCase()
    if (segment !== 'NSE' && segment !== 'NSE_CM') continue
    if (!instrument.symbol?.toUpperCase().endsWith('-EQ')) continue
    const symbol = instrument.name?.trim().toUpperCase()
    const token = instrument.token?.trim()
    if (symbol && token) tokenBySymbol.set(symbol, token)
  }

  const sectorBySymbol = new Map<string, string>()
  for (const row of parseNifty500Csv(nifty500Csv)) {
    const symbol = field(row, 'Symbol')?.toUpperCase()
    const industry = field(row, 'Industry')
    if (symbol && industry) sectorBySymbol.set(symbol, industry)
  }
  const overrides = parseOverrides(overridesCsv)

  const missingSectors: string[] = []
  const stocks: Stock[] = []
  for (const [symbol, lotSize] of futureBySymbol) {
    const angelToken = tokenBySymbol.get(symbol)
    const sector = overrides.get(symbol) ?? sectorBySymbol.get(symbol)
    if (!sector) missingSectors.push(symbol)
    if (!angelToken) {
      throw new Error(`No matching Angel One NSE cash -EQ instrument/token found for F&O symbol ${symbol}.`)
    }
    stocks.push({
      symbol,
      name: symbol,
      sector: sector ?? '',
      lot_size: lotSize,
      angel_token: angelToken,
    })
  }

  if (missingSectors.length) {
    throw new Error(
      `Missing sectors for ${missingSectors.length} F&O symbol(s): ${missingSectors.sort().join(', ')}. ` +
      'Add them to data/sector_overrides.csv (symbol,sector) and rerun.',
    )
  }

  const symbols = new Set<string>()
  for (const stock of stocks) {
    if (symbols.has(stock.symbol)) throw new Error(`Duplicate F&O symbol in output: ${stock.symbol}.`)
    symbols.add(stock.symbol)
    if (!stock.sector || !Number.isInteger(stock.lot_size) || stock.lot_size <= 0 || !stock.angel_token) {
      throw new Error(`Validation failed for ${stock.symbol}: sector, positive lot_size, and angel_token are required.`)
    }
  }
  return stocks.sort((left, right) => left.symbol.localeCompare(right.symbol))
}

async function download(url: string): Promise<string> {
  let lastError = 'Unknown download error'
  for (let attempt = 0; attempt <= 2; attempt += 1) {
    try {
      const { stdout } = await runFile('curl', [
        '--fail', '--location', '--silent', '--show-error', '--http1.1',
        '--connect-timeout', '30', '--max-time', '30',
        '--user-agent', browserUserAgent,
        url,
      ], { encoding: 'utf8', maxBuffer: 100 * 1024 * 1024 })
      return stdout
    } catch (error) {
      const stderr = error instanceof Error && 'stderr' in error ? String(error.stderr).trim() : ''
      lastError = stderr || (error instanceof Error ? error.message : String(error))
      if (attempt < 2) await new Promise((resolveDelay) => setTimeout(resolveDelay, 500 * (attempt + 1)))
    }
  }
  throw new Error(`Failed to download ${url} after 3 attempts: ${lastError}`)
}

async function loadSourceFiles(args: string[]): Promise<[string, string]> {
  const fromFileIndex = args.indexOf('--from-file')
  if (fromFileIndex >= 0) {
    const files = args.slice(fromFileIndex + 1)
    if (files.length !== 2 || args.length !== 3) {
      throw new Error('Usage: npm run symbols:refresh -- --from-file <angel-scrip-master.json> <nifty500.csv>')
    }
    try {
      return await Promise.all(files.map((file) => readFile(resolve(file), 'utf8'))) as [string, string]
    } catch (error) {
      throw new Error(`Could not read --from-file inputs: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return Promise.all([download(angelMasterUrl), download(nifty500Url)])
}

function csvEscape(value: string | number): string {
  return `"${String(value).replaceAll('"', '""')}"`
}

async function main() {
  const [angelText, nifty500Csv] = await loadSourceFiles(process.argv.slice(2))
  let angelInstruments: AngelInstrument[]
  try {
    angelInstruments = JSON.parse(angelText) as AngelInstrument[]
    if (!Array.isArray(angelInstruments)) throw new Error('Expected a JSON array.')
  } catch (error) {
    throw new Error(`Invalid Angel One scrip master JSON (${angelMasterUrl} or --from-file): ${String(error)}`)
  }
  const overridesCsv = await readFile(resolve('data/sector_overrides.csv'), 'utf8').catch((error: unknown) => {
    throw new Error(`Could not read data/sector_overrides.csv: ${error instanceof Error ? error.message : String(error)}`)
  })
  const stocks = buildStocks(angelInstruments, nifty500Csv, overridesCsv)
  const output = [
    'symbol,name,sector,lot_size,angel_token',
    ...stocks.map((stock) => [stock.symbol, stock.name, stock.sector, stock.lot_size, stock.angel_token]
      .map(csvEscape).join(',')),
  ].join('\n') + '\n'
  await writeFile(resolve('data/fno_stocks.csv'), output)
  const fetchedAt = new Date().toISOString().slice(0, 10)
  await writeFile(resolve('data/SOURCES.md'), [
    '# Symbol data sources', '',
    `Fetch date: ${fetchedAt}`, '',
    `- F&O contracts, nearest-expiry lot sizes, and NSE cash tokens: [Angel One SmartAPI scrip master](${angelMasterUrl})`,
    `- Industry classification: [Nifty 500 constituents CSV](${nifty500Url})`,
    '- Additional sectors: `data/sector_overrides.csv` (maintained locally in the repository).', '',
    `Rows generated: ${stocks.length}`, '',
    `The universe uses distinct NFO FUTSTK names at the nearest unexpired expiry (${stocks.length} symbols).`,
  ].join('\n') + '\n')
  console.log(`Wrote ${stocks.length} symbols. Duplicate symbols: 0.`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Symbol refresh failed.')
    process.exitCode = 1
  })
}
