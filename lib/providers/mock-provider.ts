import { day, minute, session, type Calendar, type Timeframe } from '../core'
import { intervalFor, marketMidnight, monday, weekly } from './bars'
import { readSymbolUniverse, type Stock } from './catalog'
import type { Candle, OptionChain, PriceProvider, PriceQuote } from './types'

export { readSymbolUniverse, type Stock } from './catalog'
export type { Candle, PriceProvider } from './types'

function hash(input: string) {
  let result = 2166136261
  for (const char of input) result = Math.imul(result ^ char.charCodeAt(0), 16777619)
  return result >>> 0
}
const cents = (n: number) => Math.round(n * 100) / 100

export class MockProvider implements PriceProvider {
  private readonly symbols: Map<string, Stock>
  constructor(stocks = readSymbolUniverse(), private readonly seed = 0x51a7c0de,
    private readonly now = Date.now, private readonly calendar?: Calendar) {
    this.symbols = new Map(stocks.map(stock => [stock.symbol, stock]))
  }

  private walk(stock: Stock, midnight: number, minutes: number) {
    const base = hash(stock.symbol + this.seed)
    let random = hash(stock.symbol + ':' + midnight + ':' + this.seed)
    let price = (stock.instrument_type === 'index' ? 5000 + base % 45000 : 50 + base % 4500)
      * (0.95 + (random % 1001) / 10000)
    const prices = [cents(price)]
    for (let i = 0; i < minutes; i++) {
      random = (Math.imul(random, 1664525) + 1013904223) >>> 0
      price *= 1 + (random / 4294967296 - 0.5) * 0.003
      prices.push(cents(price))
    }
    return prices
  }

  async getLtp(symbols: readonly string[]): Promise<Partial<Record<string, PriceQuote>>> {
    const timestamp = this.now()
    const midnight = marketMidnight(timestamp)
    const hours = session(timestamp, this.calendar)
    const elapsed = hours ? Math.max(0, Math.floor((Math.min(timestamp, hours.close) - hours.open) / minute)) : 0
    return Object.fromEntries([...new Set(symbols)].flatMap(symbol => {
      const stock = this.symbols.get(symbol)
      return stock ? [[symbol, {
        price: this.walk(stock, midnight, elapsed)[elapsed], timestamp, quote_time_source: 'fetch' as const,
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
