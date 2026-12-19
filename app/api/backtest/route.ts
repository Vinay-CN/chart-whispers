import { backtestRange } from '../../../lib/core/backtest'
import { serverSupabase } from '../../../lib/db/server'
import { demoTime } from '../../../lib/workspace/market'
import { timeframes } from '../../../lib/workspace/model'
import { demoProvider, instruments, liveWorkspace } from '../../../lib/workspace/server'

export const runtime = 'nodejs'
const symbols = new Set(instruments.map(item => item.symbol))
const headers = { 'Cache-Control': 'private, no-store' }

export async function POST(request: Request) {
  const input = await request.json().catch(() => null)
  if (!input || typeof input.demo !== 'boolean' || !symbols.has(input.symbol) || !timeframes.includes(input.timeframe) ||
      ![1, 3, 6].includes(input.months) || (input.through !== undefined && !Number.isSafeInteger(input.through))) {
    return Response.json({ error: 'Invalid historical data request.' }, { status: 400, headers })
  }
  if (!input.demo) {
    const database = await serverSupabase()
    if (!(await database?.auth.getUser())?.data.user) return Response.json({ error: 'Sign in required.' }, { status: 401, headers })
  }
  const now = input.demo ? demoTime : Date.now()
  // One run uses the same end for every symbol, including when the user changes the results chart.
  const through = input.demo ? demoTime : input.through ?? now
  if (through > now || through < now - 24 * 3600_000) {
    return Response.json({ error: 'Start a new run to refresh the historical period.' }, { status: 400, headers })
  }
  const range = backtestRange(through, input.months)
  try {
    const live = input.demo ? undefined : await liveWorkspace()
    const provider = live?.provider ?? demoProvider
    const candles = await provider.getCandles(input.symbol, input.timeframe, new Date(range.from), new Date(range.through))
    return Response.json({ candles, range, calendar: live?.calendar }, { headers })
  } catch {
    return Response.json({ error: 'Historical candles are unavailable for this symbol.' }, { status: 502, headers })
  }
}
