import { serverSupabase } from '../../../lib/db/server'
import { atr, day, latestClose, marketOpen } from '../../../lib/core'
import { demoProvider, instruments, liveWorkspace } from '../../../lib/workspace/server'
import { demoTime, type MarketSnapshot } from '../../../lib/workspace/market'
import { timeframes } from '../../../lib/workspace/model'
import { configuredMarket } from '../../../lib/providers/market-config'
import type { Candle, PriceProvider } from '../../../lib/providers/types'

export const runtime = 'nodejs'

const catalog = new Set(instruments.map(row => row.symbol))
type Frame = typeof timeframes[number]
const historyDays: Record<Frame, number> = { '5m': 8, '15m': 8, '1h': 12, '1D': 70, '1W': 140 }
const history = new Map<string, { expires: number; bars: Candle[] }>()
const demoHistory = new Map<string, Candle[]>()
let queuedHistory: Promise<void> | undefined

async function refreshHistory(provider: PriceProvider, symbol: string, frame: Frame, now: number) {
  const bars = await provider.getCandles(symbol, frame, new Date(now - historyDays[frame] * day), new Date(now))
  history.set(symbol + ':' + frame, { expires: now + 60_000, bars })
}

export async function POST(request: Request) {
  const data = await request.json().catch(() => null)
  if (!data || typeof data.demo !== 'boolean' || !Array.isArray(data.series) || data.series.length > catalog.size * timeframes.length) {
    return Response.json({ error: 'Invalid market request' }, { status: 400 })
  }
  if (!data.demo) {
    const supabase = await serverSupabase()
    if (!(await supabase?.auth.getUser())?.data.user) return Response.json({ error: 'Sign in required' }, { status: 401 })
  }
  const series = [...new Set<unknown>(data.series)].flatMap(key => {
    if (typeof key !== 'string') return []
    const [symbol, frame, extra] = key.split(':')
    return extra === undefined && catalog.has(symbol) && timeframes.includes(frame as Frame)
      ? [{ key, symbol, frame: frame as Frame }] : []
  })
  const symbols = [...new Set(series.map(row => row.symbol))]
  const now = data.demo ? demoTime : Date.now()
  const snapshot: MarketSnapshot = { now, provider: !data.demo && process.env.PRICE_PROVIDER === 'angel' ? 'angel' : 'mock', quotes: {}, candles: {}, expiry: {}, degraded: false }
  const quotesOnly = data.quotesOnly === true
  const scanOnly = data.scanOnly === true
  const atrBySeries: Record<string, number | null> = {}
  if (scanOnly) snapshot.atrBySeries = atrBySeries
  function put(key: string, frame: Frame, bars: Candle[]) {
    if (scanOnly) {
      const bar = latestClose(bars, frame, now, snapshot.calendar)
      const newest = bar && bars.find(entry => entry.closeAt === bar.closeAt)
      snapshot.candles[key] = newest ? [newest] : []
      atrBySeries[key] = atr(bars, frame, now, 14, snapshot.calendar)
    } else snapshot.candles[key] = bars.slice(-180)
  }
  try {
    snapshot.calendar = data.demo ? undefined : configuredMarket()
    snapshot.isOpen = marketOpen(now, snapshot.calendar)
    const live = data.demo ? undefined : await liveWorkspace()
    const provider: PriceProvider = live?.provider ?? demoProvider
    if (live?.angel) {
      snapshot.warnings = [
        ...(live.angel.masterStale ? ['Using a saved copy of the Angel One instrument master.'] : []),
        ...(live.angel.missingSymbols.length ? ['Some catalog symbols are missing from the Angel One master.'] : []),
      ]
    }
    const prices = data.historyOnly === true ? Promise.resolve() :
      (live ? live.prices.read(symbols, data.chart === true) : demoProvider.getLtp(symbols).then(quotes => ({ quotes, closedPrices: {} })))
        .then(({ quotes, closedPrices }) => {
          snapshot.quotes = quotes
          snapshot.closedPrices = closedPrices
          snapshot.lastTickAt = live?.prices.lastTickAt
          if (live?.prices.error) snapshot.degraded = true
        }, () => { snapshot.degraded = true })
    for (const symbol of symbols) snapshot.expiry[symbol] = provider.getExpiry?.(symbol)
    if (!quotesOnly && data.demo) {
      await Promise.all(series.map(async ({ key, symbol, frame }) => {
        const bars = demoHistory.get(key) ?? await provider.getCandles(symbol, frame, new Date(now - historyDays[frame] * day), new Date(now))
        demoHistory.set(key, bars)
        put(key, frame, bars)
      }))
    } else if (!quotesOnly) {
      const due = series.filter(row => (history.get(row.key)?.expires ?? 0) <= now)
        .sort((a, b) => (history.get(a.key)?.expires ?? 0) - (history.get(b.key)?.expires ?? 0))
      const first = due[0]
      if (first && !queuedHistory) queuedHistory = refreshHistory(provider, first.symbol, first.frame, now)
        .catch(() => {
          snapshot.degraded = true
          history.set(first.key, { expires: now + 30_000, bars: history.get(first.key)?.bars ?? [] })
        }).finally(() => { queuedHistory = undefined })
      await queuedHistory
      for (const row of series) put(row.key, row.frame, history.get(row.key)?.bars ?? [])
    }
    await prices
    if (snapshot.isOpen && (scanOnly || data.chart === true) && provider.getFuturesOi) {
      snapshot.futuresOi = await provider.getFuturesOi(symbols).catch(() => ({}))
    }
    if (!data.demo) snapshot.now = Date.now()
  } catch {
    snapshot.degraded = true
  }
  return Response.json(snapshot, { headers: { 'Cache-Control': 'private, no-store' } })
}
