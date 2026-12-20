'use client'

import { useEffect, useRef, useState } from 'react'
import type { PriceQuote } from '../lib/providers/types'
import type { MarketSnapshot } from '../lib/workspace/market'

type DemoSnapshot = { requestBody: string; next: MarketSnapshot }
function readSnapshots(key: string): DemoSnapshot[] {
  const value = JSON.parse(localStorage.getItem(key) ?? '[]')
  return Array.isArray(value) ? value : value?.requestBody ? [value] : []
}

export function useMarket(demo: boolean, series: readonly string[], view: 'scan' | 'history' | 'chart' | 'quotes' = 'scan') {
  const requestBody = JSON.stringify({ demo, series: [...new Set(series)].sort(), historyOnly: view === 'history', scanOnly: view === 'scan', quotesOnly: view === 'quotes', chart: view === 'chart' })
  const storageKey = view === 'scan' ? 'chart-whispers:demo-market' : view === 'quotes' ? 'chart-whispers:demo-indices' :
    view === 'chart' ? 'chart-whispers:demo-chart-pages' : 'chart-whispers:demo-charts'
  const hasSeries = series.length > 0
  const streamSymbol = view === 'chart' ? series[0]?.split(':')[0] : undefined
  const latestStream = useRef<{ symbol: string; quote: PriceQuote; heardAt: number } | null>(null)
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
        const tick = latestStream.current
        if (snapshot.isOpen && streamSymbol && tick?.symbol === streamSymbol &&
          tick.quote.timestamp > (snapshot.quotes[streamSymbol]?.timestamp ?? 0)) {
          snapshot.quotes[streamSymbol] = { ...tick.quote, previousClose: snapshot.quotes[streamSymbol]?.previousClose }
        }
        setResult({ requestBody, snapshot })
        setClock(snapshot.now)
        setFailure('')
        if (demo) {
          retry = snapshot.degraded
          try {
            const recent = view === 'chart' ? readSnapshots(storageKey).filter(row => row.requestBody !== requestBody).slice(0, 7) : []
            localStorage.setItem(storageKey, JSON.stringify([{ requestBody, next: snapshot }, ...recent]))
          } catch {}
        }
      } catch {
        if (abort.signal.aborted) return
        setFailure(requestBody)
        if (demo) {
          try {
            const cached = readSnapshots(storageKey).find(row => row.requestBody === requestBody)
            if (cached) setResult({ requestBody, snapshot: cached.next })
          } catch {}
        }
      } finally {
        if (retry && !abort.signal.aborted) timer = setTimeout(load, demo ? 3000 : view === 'chart' &&
          Date.now() - (latestStream.current?.heardAt ?? 0) > 5000 ? 2000 : 5000)
      }
    }
    if (hasSeries) void load()
    return () => { abort.abort(); clearTimeout(timer); clearInterval(clockTimer) }
  }, [demo, view, hasSeries, requestBody, storageKey, streamSymbol])
  const market = result?.requestBody === requestBody ? result.snapshot : null
  const canStream = !demo && market?.provider === 'angel' && market.isOpen === true
  useEffect(() => {
    if (!canStream || !streamSymbol) return
    let retry: ReturnType<typeof setTimeout>
    let source: EventSource | undefined
    function start(symbol: string) {
      source = new EventSource('/api/market-stream?symbol=' + encodeURIComponent(symbol))
      source.onmessage = event => {
        const quote: PriceQuote = JSON.parse(event.data)
        latestStream.current = { symbol, quote, heardAt: Date.now() }
        setResult(current => {
          if (current?.requestBody !== requestBody || !current.snapshot.isOpen) return current
          const previous = current.snapshot.quotes[symbol]
          if (previous && previous.timestamp > quote.timestamp) return current
          return { ...current, snapshot: { ...current.snapshot, lastTickAt: quote.timestamp,
            quotes: { ...current.snapshot.quotes, [symbol]: { ...quote, previousClose: previous?.previousClose } } } }
        })
      }
      source.onerror = () => {
        source?.close()
        retry = setTimeout(() => start(symbol), 12_000)
      }
    }
    start(streamSymbol)
    return () => {
      source?.close()
      clearTimeout(retry)
      latestStream.current = null
    }
  }, [canStream, requestBody, streamSymbol])
  return { market, now: demo || view === 'history' ? market?.now ?? 0 : clock, error: failure === requestBody }
}
