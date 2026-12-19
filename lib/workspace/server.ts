import { readSymbolUniverse } from '../providers/catalog'
import { MockProvider } from '../providers/mock-provider'
import { sessionDate, type Calendar } from '../core'
import { configuredMarket } from '../providers/market-config'
import { LiveQuotes } from '../providers/live-quotes'
import { QuoteStream } from '../providers/quote-stream'
import { AngelOneProvider } from '../providers/angel-one-provider'
import type { PriceProvider } from '../providers/types'
import { createPriceProvider } from '../providers'
import { demoTime } from './market'
import type { Instrument, SavedLevel } from './model'

const stocks = readSymbolUniverse()
export const instruments: Instrument[] = stocks.map(s => ({
  symbol: s.symbol, name: s.name, sector: s.sector, lot: s.lot_size, type: s.instrument_type ?? 'stock',
}))
export const demoProvider = new MockProvider(stocks, undefined, () => demoTime)
type Live = {
  provider: PriceProvider
  angel?: AngelOneProvider
  calendar: Calendar
  prices: LiveQuotes
  stream?: QuoteStream
}
const shared = globalThis as typeof globalThis & {
  chartWhispersLive?: { date: string; pending: Promise<Live> }
}

export function liveWorkspace() {
  const date = sessionDate(Date.now())
  if (shared.chartWhispersLive?.date !== date) {
    const pending = Promise.resolve().then(async () => {
      const calendar = configuredMarket()
      const provider = await createPriceProvider()
      const angel = provider instanceof AngelOneProvider ? provider : undefined
      return { provider, angel, calendar, prices: new LiveQuotes(provider, calendar, Date.now, !process.env.VERCEL),
        ...(angel ? { stream: new QuoteStream(angel, calendar) } : {}) }
    }).catch(error => {
      if (shared.chartWhispersLive?.pending === pending) shared.chartWhispersLive = undefined
      throw error
    })
    shared.chartWhispersLive = { date, pending }
  }
  return shared.chartWhispersLive.pending
}

export async function liveProvider() {
  return (await liveWorkspace()).provider
}

export async function sampleLevels(): Promise<SavedLevel[]> {
  const symbols = ['RELIANCE', 'INFY', 'HDFCBANK', 'TATASTEEL', 'NIFTY', 'SBIN', 'ICICIBANK', 'HINDALCO']
  const quotes = await demoProvider.getLtp(symbols)
  return symbols.flatMap((symbol, index) => {
    const price = quotes[symbol]?.price
    if (price === undefined) return []
    const round = (value: number) => Math.round(value * 100) / 100
    const role = index % 2 && symbol !== 'SBIN' ? 'resistance' : 'support'
    const trendline = symbol === 'TATASTEEL'
    const edge = round(price * (symbol === 'SBIN' ? 0.998 : 1 + (role === 'resistance' ? 1 : -1) * (index + 1) * 0.0009))
    const upper = symbol === 'INFY' || trendline || symbol === 'SBIN' ? round(edge + price * (symbol === 'SBIN' ? 0.004 : 0.002)) : edge
    const primary: SavedLevel = {
      id: '00000000-0000-4000-8000-' + String(index + 1).padStart(12, '0'), symbol,
      label: role === 'resistance' ? 'R1' : 'S1', kind: trendline ? 'trendline' : role,
      ...(trendline ? { trend_role: 'resistance' as const, t1: demoTime - 4 * 3600_000, p1: edge, t2: demoTime, p2: upper } : {}),
      low: edge, high: upper, timeframe: '15m', notes: '', tags: ['Demo'], active: true, revision: 1,
    }
    const anchors = [
      ['S2', 'support', 0.977, 0.977],
      ['S1', 'support', 0.988, 0.988],
      ['R1', 'resistance', 1.012, 1.012],
      ['R2', 'resistance', 1.022, symbol === 'RELIANCE' ? 1.026 : 1.022],
    ] as const
    return [primary, ...anchors.filter(([label]) => label !== primary.label).map(([label, kind, low, high], extra): SavedLevel => ({
      id: '00000000-0000-4000-8000-' + String((index === 0 ? 10 : 100 + index * 4) + extra).padStart(12, '0'),
      symbol, label, kind, low: round(price * low), high: round(price * high), timeframe: '15m',
      notes: '', tags: ['Demo'], active: true, revision: 1,
    }))]
  })
}
