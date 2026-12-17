import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'csv-parse/sync'

export type Stock = {
  symbol: string
  name: string
  sector: string
  instrument_type?: 'stock' | 'index'
  lot_size: number
  lot_size_next?: number
  angel_token: string
}

export function readSymbolUniverse(path = join(process.cwd(), 'data/fno_stocks.csv')): Stock[] {
  const rows = parse(readFileSync(path, 'utf8'), {
    bom: true, columns: true, skip_empty_lines: true, comment: '#', comment_no_infix: true,
  }) as Record<string, string>[]
  return rows.filter(row => row.symbol).map(row => ({
    symbol: row.symbol, name: row.name, sector: row.sector,
    instrument_type: row.instrument_type === 'index' ? 'index' : 'stock',
    lot_size: Number(row.lot_size),
    lot_size_next: row.lot_size_next ? Number(row.lot_size_next) : undefined,
    angel_token: row.angel_token,
  }))
}
