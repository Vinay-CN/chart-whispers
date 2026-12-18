'use client'

import { useEffect, useState } from 'react'
import type { MarketSnapshot } from '../lib/workspace/market'

const delay = 3000

export function useMarket(demo: boolean, series: readonly string[], view: 'scan' | 'history' | 'chart' | 'quotes' = 'scan') {
  const requestBody = JSON.stringify({ demo, series: [...new Set(series)].sort(), historyOnly: view === 'history', scanOnly: view === 'scan', quotesOnly: view === 'quotes' })
  const storageKey = view === 'scan' ? 'chart-whispers:demo-market' : view === 'quotes' ? 'chart-whispers:demo-indices' : 'chart-whispers:demo-charts'
  const hasSeries = series.length > 0
  const [result, setResult] = useState<{ requestBody: string; snapshot: MarketSnapshot } | null>(null)
  const [clock, setClock] = useState(0)
  const [failure, setFailure] = useState('')
  useEffect(() => {
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    let lastReceived = 0
    let lastServerTime = 0
    const clockTimer = !demo && view !== 'history' ? setInterval(() => {
      if (lastReceived) setClock(lastServerTime + (Date.now() - lastReceived))
    }, 1000) : undefined
    async function load() {
      let retry = true
      try {
        const response = await fetch('/api/market', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: requestBody, signal: abort.signal,
        })
        if (!response.ok) throw new Error()
        const snapshot: MarketSnapshot = await response.json()
        if (abort.signal.aborted) return
        lastReceived = Date.now()
        lastServerTime = snapshot.now
        setResult({ requestBody, snapshot })
        setClock(snapshot.now)
        setFailure('')
        if (demo) {
          retry = snapshot.degraded
          try { localStorage.setItem(storageKey, JSON.stringify({ requestBody, next: snapshot })) } catch {}
        }
      } catch {
        if (abort.signal.aborted) return
        setFailure(requestBody)
        if (demo) {
          try {
            const cached = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
            if (cached?.requestBody === requestBody) setResult({ requestBody, snapshot: cached.next })
          } catch {}
        }
      } finally {
        if (retry && !abort.signal.aborted) timer = setTimeout(load, delay)
      }
    }
    if (hasSeries) void load()
    return () => { abort.abort(); clearTimeout(timer); clearInterval(clockTimer) }
  }, [demo, view, hasSeries, requestBody, storageKey])
  const market = result?.requestBody === requestBody ? result.snapshot : null
  return { market, now: demo || view === 'history' ? market?.now ?? 0 : clock, error: failure === requestBody }
}
