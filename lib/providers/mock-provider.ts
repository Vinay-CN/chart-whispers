import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'csv-parse/sync'
import { day, minute, positive, session, type Calendar, type Timeframe } from '../core'
import { intervalFor, marketMidnight, monday, weekly } from './bars'
import { readSymbolUniverse, type Stock } from './catalog'
import type { Candle, FuturesOi, OptionChain, PriceProvider, PriceQuote } from './types'

export { readSymbolUniverse, type Stock } from './catalog'
export type { Candle, PriceProvider } from './types'

function hash(input: string) {
  let result = 2166136261
  for (const char of input) result = Math.imul(result ^ char.charCodeAt(0), 16777619)
  return result >>> 0
}
const cents = (n: number) => Math.round(n * 100) / 100
let seedPrices: Map<string, number> | undefined

function readPriceFile(path: string) {
  const rows = parse(readFileSync(path, 'utf8'), {
    columns: true, comment: '#', comment_no_infix: true, skip_empty_lines: true, trim: true,
  }) as { symbol: string; price: string }[]
  const prices = new Map<string, number>()
  for (const { symbol, price } of rows) {
    const value = Number(price)
    if (!symbol || prices.has(symbol) || !positive(value)) throw new Error('Invalid demo price seed.')
    prices.set(symbol, value)
  }
  return prices
}

export function readMockSeedPrices(path?: string) {
  if (path) return readPriceFile(path)
  const baseline = readPriceFile(join(process.cwd(), 'data/demo-price-baseline.csv'))
  const snapshot = join(process.cwd(), 'data/demo-price-snapshot.csv')
  if (existsSync(snapshot)) {
    for (const [symbol, price] of readPriceFile(snapshot)) if (baseline.has(symbol)) baseline.set(symbol, price)
  }
  return baseline
}

export class MockProvider implements PriceProvider {
  private readonly symbols: Map<string, Stock>
  private readonly anchors: ReadonlyMap<string, number>
  constructor(stocks = readSymbolUniverse(), private readonly seed = 0x51a7c0de,
    private readonly now = Date.now, private readonly calendar?: Calendar, anchors?: ReadonlyMap<string, number>) {
    this.symbols = new Map(stocks.map(stock => [stock.symbol, stock]))
    this.anchors = anchors ?? (seedPrices ??= readMockSeedPrices())
    const missing = stocks.find(stock => !positive(this.anchors.get(stock.symbol) ?? NaN))
    if (missing) throw new Error('Missing positive demo price for ' + missing.symbol)
  }

  private walk(stock: Stock, midnight: number, minutes: number) {
    let random = hash(stock.symbol + ':' + midnight + ':' + this.seed)
    let price = this.anchors.get(stock.symbol)! * (0.991 + (random % 1801) / 100_000)
    const prices = [cents(price)]
    for (let i = 0; i < minutes; i++) {
      random = (Math.imul(random, 1664525) + 1013904223) >>> 0
      price *= 1 + (random / 4294967296 - 0.5) * (stock.instrument_type === 'index' ? 0.001 : 0.0016)
      prices.push(cents(price))
    }
    return prices
  }

  async getLtp(symbols: readonly string[]): Promise<Partial<Record<string, PriceQuote>>> {
    const timestamp = this.now()
    const midnight = marketMidnight(timestamp)
    const hours = session(timestamp, this.calendar)
    const elapsed = hours ? Math.max(0, Math.floor((Math.min(timestamp, hours.close) - hours.open) / minute)) : 0
    let previous = midnight - day
    let previousHours = session(previous, this.calendar)
    while (!previousHours) {
      previous -= day
      previousHours = session(previous, this.calendar)
    }
    const closeMinute = (previousHours.close - previousHours.open) / minute
    return Object.fromEntries([...new Set(symbols)].flatMap(symbol => {
      const stock = this.symbols.get(symbol)
      return stock ? [[symbol, {
        price: this.walk(stock, midnight, elapsed)[elapsed],
        previousClose: this.walk(stock, previous, closeMinute)[closeMinute],
        timestamp, quote_time_source: 'fetch' as const,
      }]] : []
    }))
  }

  async getCandles(symbol: string, timeframe: Timeframe, from: Date, to: Date) {
    const stock = this.symbols.get(symbol)
    const start = from.getTime()
    const through = Math.min(to.getTime(), this.now())
    if (!stock || !Number.isFinite(start) || !Number.isFinite(through) || start > through) return []
    const isWeekly = timeframe.toLowerCase() === '1w'
    const span = intervalFor(timeframe).span
    const candles: Candle[] = []
    for (let date = isWeekly ? monday(start) : marketMidnight(start); date <= through; date += day) {
      const hours = session(date, this.calendar)
      if (!hours || hours.open > through) continue
      const prices = this.walk(stock, date, (hours.close - hours.open) / minute)
      for (let openAt = hours.open; openAt < hours.close; openAt += span) {
        const closeAt = Math.min(openAt + span, hours.close)
        if (closeAt > through) break
        if (!isWeekly && closeAt < start) continue
        const samples = prices.slice((openAt - hours.open) / minute, (closeAt - hours.open) / minute + 1)
        candles.push({
          openAt, closeAt, timeframe, complete: true, open: samples[0], close: samples[samples.length - 1],
          high: Math.max(...samples), low: Math.min(...samples),
          volume: stock.instrument_type === 'index' ? 0 : samples.length * (100 + hash(symbol + openAt + this.seed) % 3000),
        })
      }
    }
    return isWeekly ? weekly(candles, start, through, this.calendar) : candles
  }

  getExpiry() { return '2026-12-29' }

  async getFuturesOi(symbols: readonly string[]): Promise<FuturesOi> {
    const now = this.now()
    return Object.fromEntries([...new Set(symbols)].filter(symbol => this.symbols.has(symbol)).map(symbol => {
      const base = 100_000 + hash(symbol + this.seed) % 900_000
      const sample = (capturedAt: number) => ({
        capturedAt, expiry: this.getExpiry(), openInterest: base + hash(symbol + Math.floor(capturedAt / minute)) % 4000,
      })
      return [symbol, { current: sample(now), previous: sample(now - minute) }]
    }))
  }

  async getOptionChain(symbol: string, expiry: string): Promise<OptionChain> {
    const quote = (await this.getLtp([symbol]))[symbol]
    if (!quote) return { status: 'unavailable', reason: 'Unknown symbol' }
    const step = quote.price >= 5000 ? 100 : quote.price >= 500 ? 10 : 5
    const center = Math.round(quote.price / step)
    const strikes = Array.from({ length: 11 }, (_, i) => {
      const strike = (center + i - 5) * step
      return {
        strike,
        call: (11 - Math.abs(i - 7)) * 1000 + hash(symbol + expiry + strike + this.seed) % 1000,
        put: (11 - Math.abs(i - 3)) * 1000 + hash(expiry + symbol + strike + this.seed) % 1000,
      }
    }).filter(row => row.strike > 0)
    return { status: 'ok', expiry, capturedAt: quote.timestamp, strikes }
  }
}
