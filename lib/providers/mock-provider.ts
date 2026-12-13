import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export type Stock = {
  symbol: string
  name: string
  sector: string
  lot_size: number
  angel_token: string
}

export type Candle = {
  time: string
  open: number
  high: number
  low: number
  close: number
}

export interface PriceProvider {
  getLtp(symbols: string[]): Promise<Record<string, number>>
  getCandles(symbol: string, timeframe: string, from: Date, to: Date): Promise<Candle[]>
}

function parseCsvLine(line: string): string[] {
  return line.match(/(?:"(?:[^"]|"")*"|[^,]*)(?:,|$)/g)?.map((field) =>
    field.replace(/,$/, '').replace(/^"|"$/g, '').replaceAll('""', '"'),
  ) ?? []
}

export function readSymbolUniverse(csvPath = join(process.cwd(), 'data/fno_stocks.csv')): Stock[] {
  const lines = readFileSync(csvPath, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim() && !line.startsWith('#'))
  const [header, ...records] = lines
  const columns = parseCsvLine(header)

  return records.map((line) => {
    const values = parseCsvLine(line)
    return Object.fromEntries(columns.map((column, index) => [column, values[index] ?? ''])) as unknown as Stock
  }).filter((stock) => stock.symbol)
}

function hashSymbol(symbol: string): number {
  let hash = 2166136261
  for (const character of symbol) {
    hash ^= character.charCodeAt(0)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

export class MockProvider implements PriceProvider {
  private readonly seed: number

  constructor(
    private readonly stocks: Stock[] = readSymbolUniverse(),
    seed = 0x51a7c0de,
  ) {
    this.seed = seed >>> 0
  }

  async getLtp(symbols: string[]): Promise<Record<string, number>> {
    return Object.fromEntries(symbols.flatMap((symbol) => {
      if (!this.stocks.some((stock) => stock.symbol === symbol)) return []
      const randomSeed = (hashSymbol(symbol) ^ this.seed) >>> 0
      const price = 50 + (randomSeed % 49500) / 100
      return [[symbol, Number(price.toFixed(2))]]
    }))
  }

  async getCandles(symbol: string, timeframe: string, from: Date, to: Date): Promise<Candle[]> {
    if (!this.stocks.some((stock) => stock.symbol === symbol)) return []
    const base = (await this.getLtp([symbol]))[symbol]
    const interval = timeframeMilliseconds(timeframe)
    const candles: Candle[] = []
    let price = base
    for (let timestamp = Math.ceil(from.getTime() / interval) * interval; timestamp <= to.getTime(); timestamp += interval) {
      const random = seededValue(hashSymbol(symbol) ^ this.seed ^ timestamp)
      const close = Math.max(0.01, price + (random - 0.5) * price * 0.01)
      candles.push({
        time: new Date(timestamp).toISOString(),
        open: Number(price.toFixed(2)),
        high: Number(Math.max(price, close).toFixed(2)),
        low: Number(Math.min(price, close).toFixed(2)),
        close: Number(close.toFixed(2)),
      })
      price = close
    }
    return candles
  }
}

function timeframeMilliseconds(timeframe: string): number {
  const intervals: Record<string, number> = {
    '5m': 5 * 60_000,
    '15m': 15 * 60_000,
    '1h': 60 * 60_000,
    '1d': 24 * 60 * 60_000,
    '1w': 7 * 24 * 60 * 60_000,
  }
  return intervals[timeframe.toLowerCase()] ?? intervals['1d']
}

function seededValue(seed: number): number {
  let value = seed >>> 0
  value ^= value << 13
  value ^= value >>> 17
  value ^= value << 5
  return (value >>> 0) / 0xffffffff
}
