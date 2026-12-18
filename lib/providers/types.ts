import type { Candle as CoreCandle, Quote as CoreQuote, Timeframe } from '../core'

export type PriceQuote = {
  price: number
  previousClose?: number
  timestamp: number
  quote_time_source: 'exchange' | 'fetch'
}

export function toCoreQuote(quote: PriceQuote): CoreQuote {
  return {
    price: quote.price,
    fetchedAt: quote.timestamp,
    exchangeAt: quote.quote_time_source === 'exchange' ? quote.timestamp : undefined,
  }
}

export type Candle = CoreCandle & { openAt: number; open: number; volume: number }
export type OptionChain =
  | { status: 'ok'; expiry: string; capturedAt: number; strikes: { strike: number; call?: number; put?: number }[] }
  | { status: 'not_supported' | 'unavailable'; reason: string }

export interface PriceProvider {
  getExpiry?(symbol: string): string | undefined
  getLtp(symbols: readonly string[]): Promise<Partial<Record<string, PriceQuote>>>
  getCandles(symbol: string, timeframe: Timeframe, from: Date, to: Date): Promise<Candle[]>
  getOptionChain(symbol: string, expiry: string): Promise<OptionChain>
}
