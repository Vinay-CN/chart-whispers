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
    const edge = Math.round(price * (1 + (index % 2 ? 1 : -1) * (index + 1) / 1000) * 100) / 100
    return [{
      id: '00000000-0000-4000-8000-' + String(index + 1).padStart(12, '0'), symbol,
      label: index % 2 ? 'R1' : 'S1', kind: index % 2 ? 'resistance' : 'support',
      low: edge, high: edge, timeframe: '15m', notes: '', tags: ['Demo'], active: true, revision: 1,
    }]
  })
}
