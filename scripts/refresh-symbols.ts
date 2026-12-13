import { parse } from 'csv-parse/sync'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const nseContractsUrl =
  'https://www.nseindia.com/products-services/equity-derivatives-contract-information'
const angelMasterUrl =
  'https://margincalculator.angelone.in/OpenAPI_File/files/OpenAPIScripMaster.json'
const nseIndicesConstituentsUrl =
  'https://www.niftyindices.com/Index_Constituent_Data/ind_nifty500list.csv'

type Row = Record<string, string>
type Stock = {
  symbol: string
  name: string
  sector: string
  lot_size: number
  angel_token: string
}

const requestHeaders = {
  'user-agent':
    'Mozilla/5.0 (compatible; ChartWhispersSymbolRefresh/1.0; +https://github.com/Vinay-CN/chart-whispers)',
  accept: 'text/html,application/json,text/csv,*/*',
}

async function fetchText(url: string): Promise<string> {
  let response: Response
  try {
    response = await fetch(url, { headers: requestHeaders })
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new Error(`Network request failed for ${url}: ${reason}`, { cause: error })
  }

  if (!response.ok) {
    throw new Error(`Fetch failed (${response.status}) for ${url}`)
  }

  return response.text()
}

function parseCsv(text: string): Row[] {
  return parse(text.replace(/^\uFEFF/, ''), {
    bom: true,
    columns: true,
    skip_empty_lines: true,
    relax_column_count: true,
    trim: true,
  }) as Row[]
}

function findField(row: Row, ...patterns: RegExp[]): string | undefined {
  for (const [key, value] of Object.entries(row)) {
    if (patterns.some((pattern) => pattern.test(key)) && value.trim()) {
      return value.trim()
    }
  }
  return undefined
}

function csvLinks(html: string): Array<{ label: string; url: string }> {
  return [...html.matchAll(/<a\b[^>]*href=["']([^"']+\.(?:csv|csv\.gz)(?:\?[^"']*)?)["'][^>]*>([\s\S]*?)<\/a>/gi)]
    .map((match) => ({
      url: new URL(match[1].replaceAll('&amp;', '&'), nseContractsUrl).toString(),
      label: match[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
    }))
}

function pickLink(
  links: Array<{ label: string; url: string }>,
  patterns: RegExp[],
): string {
  const match = links.find(({ label, url }) =>
    patterns.some((pattern) => pattern.test(`${label} ${url}`)),
  )
  if (!match) {
    throw new Error(
      `Could not find an official NSE download link matching ${patterns.map(String).join(', ')}. Update the link selector using the current NSE contract-information page.`,
    )
  }
  return match.url
}

async function readContractFile(url: string): Promise<Row[]> {
  let response: Response
  try {
    response = await fetch(url, { headers: requestHeaders })
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    throw new Error(`NSE contract download request failed for ${url}: ${reason}`, { cause: error })
  }
  if (!response.ok) throw new Error(`NSE contract download failed (${response.status}): ${url}`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  let contents: string

  if (url.toLowerCase().includes('.gz')) {
    const decompressed = await new Response(
      new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),
    ).text()
    contents = decompressed
  } else {
    contents = new TextDecoder().decode(bytes)
  }

  return parseCsv(contents)
}

function toStockRows(
  underlyings: Row[],
  lots: Row[],
  angelInstruments: Array<Record<string, string>>,
  industries: Row[],
): Stock[] {
  const lotBySymbol = new Map<string, number>()
  for (const row of lots) {
    const symbol = findField(row, /^symbol$/i, /underlying/i, /security.*symbol/i)
    const lot = findField(row, /market.*lot/i, /^lot.*size$/i, /permitted.*lot/i)
    if (symbol && lot) {
      const numericLot = Number(lot.replaceAll(',', ''))
      if (Number.isInteger(numericLot) && numericLot > 0) {
        lotBySymbol.set(symbol.toUpperCase(), numericLot)
      }
    }
  }

  const stockMeta = new Map<string, { name: string; sector: string }>()
  for (const row of industries) {
    const symbol = findField(row, /^symbol$/i, /company.*symbol/i)
    const name = findField(row, /^company name$/i, /^name$/i)
    const sector = findField(row, /industry/i, /sector/i)
    if (symbol && name && sector) {
      stockMeta.set(symbol.toUpperCase(), { name, sector })
    }
  }

  const tokenBySymbol = new Map<string, string>()
  for (const instrument of angelInstruments) {
    if (instrument.exch_seg?.toLowerCase() !== 'nse_cm') continue
    if (!instrument.symbol?.toUpperCase().endsWith('-EQ')) continue
    const symbol = instrument.name?.toUpperCase()
    if (symbol && instrument.token) tokenBySymbol.set(symbol, instrument.token)
  }

  const symbols = new Set<string>()
  const stocks: Stock[] = []

  for (const row of underlyings) {
    const symbol = findField(row, /^symbol$/i, /underlying.*symbol/i, /security.*symbol/i)
      ?.toUpperCase()
    if (!symbol) continue
    if (symbols.has(symbol)) {
      throw new Error(`Duplicate symbol in official NSE underlyings list: ${symbol}`)
    }
    symbols.add(symbol)

    const meta = stockMeta.get(symbol)
    const lot = lotBySymbol.get(symbol)
    const angelToken = tokenBySymbol.get(symbol)
    if (!meta || !lot || !angelToken) {
      throw new Error(
        `Incomplete official-source mapping for ${symbol}: ${[
          !meta && 'NSE sector/name',
          !lot && 'NSE lot size',
          !angelToken && 'Angel One NSE equity token',
        ].filter(Boolean).join(', ')}`,
      )
    }

    stocks.push({
      symbol,
      name: meta.name,
      sector: meta.sector,
      lot_size: lot,
      angel_token: angelToken,
    })
  }

  if (stocks.length === 0) {
    throw new Error('The NSE underlying file produced no stock rows.')
  }

  return stocks.sort((left, right) => left.symbol.localeCompare(right.symbol))
}

async function main() {
  const html = await fetchText(nseContractsUrl)
  const links = csvLinks(html)
  const underlyingsUrl = pickLink(links, [/underlying/i, /stock introduction/i])
  const lotsUrl = pickLink(links, [/permitted lot/i, /lot size/i])
  const [underlyings, lots, angelMaster, indices] = await Promise.all([
    readContractFile(underlyingsUrl),
    readContractFile(lotsUrl),
    fetchText(angelMasterUrl).then((text) => JSON.parse(text) as Array<Record<string, string>>),
    fetchText(nseIndicesConstituentsUrl).then(parseCsv),
  ])
  const stocks = toStockRows(underlyings, lots, angelMaster, indices)
  if (stocks.some((stock) => !stock.sector || !stock.lot_size)) {
    throw new Error('Symbol validation failed. Output was not written.')
  }

  const output = [
    'symbol,name,sector,lot_size,angel_token',
    ...stocks.map((stock) =>
      [stock.symbol, stock.name, stock.sector, stock.lot_size, stock.angel_token]
        .map((value) => `"${String(value).replaceAll('"', '""')}"`)
        .join(','),
    ),
  ].join('\n')
  await writeFile(resolve(process.cwd(), 'data/fno_stocks.csv'), `${output}\n`)
  const date = new Date().toISOString().slice(0, 10)
  const sources = [
    '# Symbol data sources',
    '',
    `Fetch date: ${date}`,
    '',
    `- NSE F&O underlyings and permitted lot sizes: [NSE Equity Derivatives Contract Information](${nseContractsUrl})`,
    `- Company names and industry classification: [NSE Indices constituent data](${nseIndicesConstituentsUrl})`,
    `- NSE equity symbol tokens: [Angel One public scrip master](${angelMasterUrl})`,
    '',
    `Rows generated: ${stocks.length}`,
    '',
    'The script fails instead of writing when a listed future underlying cannot be reconciled to all required source fields.',
  ].join('\n')
  await writeFile(resolve(process.cwd(), 'data/SOURCES.md'), `${sources}\n`)
  console.log(`Wrote ${stocks.length} symbols. Duplicate symbols: 0.`)
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Symbol refresh failed.')
  process.exitCode = 1
})
