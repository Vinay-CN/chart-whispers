import { readSymbolUniverse } from '../providers/catalog'
import { MockProvider } from '../providers/mock-provider'
import { createPriceProvider } from '../providers'
import { demoTime } from './market'
import type { Instrument, SavedLevel } from './model'

const stocks = readSymbolUniverse()
export const instruments: Instrument[] = stocks.map(s => ({
  symbol: s.symbol, name: s.name, sector: s.sector, lot: s.lot_size, type: s.instrument_type ?? 'stock',
}))
export const demoProvider = new MockProvider(stocks, undefined, () => demoTime)
let live: ReturnType<typeof createPriceProvider> | undefined
export function liveProvider() {
  live ??= createPriceProvider().catch(error => { live = undefined; throw error })
  return live
}

export async function sampleLevels(): Promise<SavedLevel[]> {
  const symbols = ['RELIANCE', 'INFY', 'HDFCBANK', 'TATASTEEL', 'NIFTY']
  const quotes = await demoProvider.getLtp(symbols)
  return symbols.flatMap((symbol, index) => {
    const price = quotes[symbol]?.price
    if (price === undefined) return []
    const round = (value: number) => Math.round(value * 100) / 100
    const edge = round(price * (1 + (index % 2 ? 1 : -1) * (index + 1) * 0.0009))
    const trendline = symbol === 'TATASTEEL'
    const upper = symbol === 'INFY' || trendline ? round(edge + price * 0.002) : edge
    const level: SavedLevel = {
      id: '00000000-0000-4000-8000-' + String(index + 1).padStart(12, '0'), symbol,
      label: index % 2 ? 'R1' : 'S1', kind: trendline ? 'trendline' : index % 2 ? 'resistance' : 'support',
      ...(trendline ? { trend_role: 'resistance' as const, t1: demoTime - 4 * 3600_000, p1: edge, t2: demoTime, p2: upper } : {}),
      low: edge, high: upper, timeframe: '15m', notes: '', tags: ['Demo'], active: true, revision: 1,
    }
    if (symbol !== 'RELIANCE') return [level]
    return [level, ...([
      ['S2', 'support', 0.985, 0.985],
      ['R1', 'resistance', 1.012, 1.012],
      ['R2', 'resistance', 1.022, 1.026],
    ] as const).map(([label, kind, low, high], extra) => ({
      ...level, id: '00000000-0000-4000-8000-' + String(10 + extra).padStart(12, '0'),
      label, kind, low: round(price * low), high: round(price * high),
    }))]
  })
}
