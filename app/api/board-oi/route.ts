import { freshOi, oiLevels, oiLifetime } from '../../../lib/core'
import { serverSupabase } from '../../../lib/db/server'
import { demoTime } from '../../../lib/workspace/market'
import { demoProvider, instruments, liveProvider } from '../../../lib/workspace/server'
import type { OiResult } from '../../../lib/workspace/board'

const catalog = new Set(instruments.map(row => row.symbol))
const cache = new Map<string, { at: number; result: OiResult }>()
const freshness = oiLifetime
let inFlight: Promise<void> | undefined

export async function POST(request: Request) {
  const data = await request.json().catch(() => null)
  if (typeof data?.demo !== 'boolean' || !Array.isArray(data.symbols) || data.symbols.length > 16) {
    return Response.json({ error: 'Invalid option chain request' }, { status: 400 })
  }
  if (!data.demo) {
    const supabase = await serverSupabase()
    if (!(await supabase?.auth.getUser())?.data.user) return Response.json({ error: 'Sign in required' }, { status: 401 })
  }
  const symbols = [...new Set<unknown>(data.symbols)].filter((symbol): symbol is string =>
    typeof symbol === 'string' && catalog.has(symbol))
  try {
    const provider = data.demo ? demoProvider : await liveProvider()
    const expiryFor = (symbol: string) => 'getOptionExpiry' in provider
      ? provider.getOptionExpiry?.(symbol) : provider.getExpiry?.(symbol)
    async function load(symbol: string, expiry: string | undefined): Promise<OiResult> {
      if (!expiry) return { status: 'unavailable' }
      try {
        const chain = await provider.getOptionChain(symbol, expiry)
        if (chain.status !== 'ok') return { status: chain.status }
        const at = data.demo ? demoTime : Date.now()
        const levels = oiLevels(chain, expiry, at)
        return levels && freshOi(chain, at) && (levels.call !== null || levels.put !== null)
          ? { status: 'ok', call: levels.call, put: levels.put, expiry, capturedAt: chain.capturedAt }
          : { status: 'unavailable' }
      } catch {
        return { status: 'unavailable' }
      }
    }
    if (data.demo) return Response.json(Object.fromEntries(await Promise.all(symbols.map(async symbol =>
      [symbol, await load(symbol, expiryFor(symbol))]))), { headers: { 'Cache-Control': 'private, no-store' } })
    const pairs = symbols.map(symbol => {
      const expiry = expiryFor(symbol)
      return { symbol, expiry, key: symbol + ':' + (expiry ?? '') }
    })
    const now = Date.now()
    // A full chain shares SmartAPI's quote rate limit with the screener.
    const due = pairs.filter(pair => (cache.get(pair.key)?.at ?? 0) <= now - freshness)
      .sort((a, b) => (cache.get(a.key)?.at ?? 0) - (cache.get(b.key)?.at ?? 0))[0]
    if (due && !inFlight) {
      inFlight = load(due.symbol, due.expiry).then(result => {
        cache.set(due.key, { at: Date.now(), result })
        for (const [key, entry] of cache) {
          if (entry.at < now - 12 * freshness) cache.delete(key)
        }
      }).finally(() => { inFlight = undefined })
    }
    await inFlight
    return Response.json(Object.fromEntries(pairs.flatMap(({ symbol, key }) => {
      const entry = cache.get(key)
      return entry && entry.at > now - freshness ? [[symbol, entry.result]] : []
    })), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch {
    return Response.json({}, { status: 503 })
  }
}
