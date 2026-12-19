import { marketOpen } from '../../../lib/core'
import { serverSupabase } from '../../../lib/db/server'
import { instruments, liveWorkspace } from '../../../lib/workspace/server'

export const runtime = 'nodejs'
export const maxDuration = 60

const known = new Set(instruments.map(item => item.symbol))
const headers = { 'Content-Type': 'text/event-stream', 'Cache-Control': 'private, no-store, no-transform',
  'X-Accel-Buffering': 'no' }

export async function GET(request: Request) {
  const database = await serverSupabase()
  if (!(await database?.auth.getUser())?.data.user) return new Response(null, { status: 401 })
  const symbol = new URL(request.url).searchParams.get('symbol')
  if (!symbol || !known.has(symbol)) return new Response(null, { status: 400 })
  if (process.env.PRICE_PROVIDER !== 'angel') return new Response(null, { status: 204 })

  const live = await liveWorkspace().catch(() => null)
  if (!live?.stream || !marketOpen(Date.now(), live.calendar)) return new Response(null, { status: 204 })
  const stream = live.stream
  const encoder = new TextEncoder()
  let stop = () => {}
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false
      let lastSent = 0
      const send = (value: string) => {
        if (!closed && (controller.desiredSize ?? 0) > 0) controller.enqueue(encoder.encode(value))
      }
      const unsubscribe = stream.subscribe(symbol, quote => {
        live.prices.remember(symbol, quote, true)
        const now = Date.now()
        if (now - lastSent < 200) return
        lastSent = now
        send('data: ' + JSON.stringify(quote) + '\n\n')
      })
      const keepalive = setInterval(() => {
        if (marketOpen(Date.now(), live.calendar)) send(': keepalive\n\n')
        else stop()
      }, 10_000)
      const timeLimit = setTimeout(() => stop(), 45_000)
      stop = () => {
        if (closed) return
        closed = true
        request.signal.removeEventListener('abort', stop)
        clearInterval(keepalive)
        clearTimeout(timeLimit)
        unsubscribe()
        try { controller.close() } catch {}
      }
      if (request.signal.aborted) stop()
      else {
        request.signal.addEventListener('abort', stop, { once: true })
        send(': connected\n\n')
      }
    },
    cancel() { stop() },
  })
  return new Response(body, { headers })
}
