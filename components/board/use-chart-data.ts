'use client'

import { useEffect, useState } from 'react'
import type { Frame, OiResult, ChartOverlays } from '../../lib/workspace/board'
import { useMarket } from '../use-market'

function useOi(demo: boolean, symbols: string[], enabled: boolean) {
  const body = JSON.stringify({ demo, symbols: [...new Set(symbols)].sort() })
  const [result, setResult] = useState<{ body: string; entries: Record<string, OiResult> } | null>(null)
  const [failed, setFailed] = useState('')
  const hasSymbols = symbols.length > 0
  useEffect(() => {
    if (!enabled || !hasSymbols) return
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function load() {
      let retry = true
      try {
        const res = await fetch('/api/board-oi', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: abort.signal,
        })
        if (!res.ok) throw new Error()
        const entries: Record<string, OiResult> = await res.json()
        if (!abort.signal.aborted) {
          setResult({ body, entries })
          setFailed('')
          retry = !demo
        }
      } catch {
        if (!abort.signal.aborted) setFailed(body)
      } finally {
        if (retry && !abort.signal.aborted) timer = setTimeout(load, 3000)
      }
    }
    void load()
    return () => { abort.abort(); clearTimeout(timer) }
  }, [body, demo, enabled, hasSymbols])
  return { oi: enabled && result?.body === body ? result.entries : {}, oiError: enabled && failed === body }
}

export function useChartData(demo: boolean, symbols: string[], timeframe: Frame, overlays: ChartOverlays, includeQuotes = false) {
  const details = useMarket(demo, symbols.flatMap(s => [
    s + ':' + timeframe, ...((overlays.previousDay || overlays.periods || overlays.pivots) && timeframe !== '1D' ? [s + ':1D'] : []),
  ]), includeQuotes ? 'chart' : 'history')
  return { ...details, ...useOi(demo, symbols, overlays.oi) }
}
