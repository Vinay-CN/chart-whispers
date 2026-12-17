'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { acceptQuote, atr, rankStocks, scan, type Timeframe } from '../lib/core'
import { toCoreQuote } from '../lib/providers/types'
import { timeframeLabel, type Instrument, type SavedLevel } from '../lib/workspace/model'
import type { MarketSnapshot } from '../lib/workspace/market'
import type { WorkspaceData } from '../lib/db/levels'

const statuses = {
  near_support: 'Near support', near_resistance: 'Near resistance', in_zone: 'In zone',
  broke_out_today: 'Broke out today', broke_down_today: 'Broke down today',
}
const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
const formatExpiry = (expiry: string) => new Intl.DateTimeFormat('en-IN', {
  month: 'short', day: 'numeric', timeZone: 'UTC',
}).format(new Date(expiry))

export function Dashboard({ levels, catalog, mode, threshold, setMode, demo }: {
  levels: SavedLevel[]; catalog: Instrument[]; mode: WorkspaceData['distanceMode']; threshold: number
  setMode: (mode: WorkspaceData['distanceMode']) => void; demo: boolean
}) {
  const groups = useMemo(() => {
    const map = new Map<string, SavedLevel[]>()
    for (const level of levels) {
      if (level.active) map.set(level.symbol, [...(map.get(level.symbol) ?? []), level])
    }
    return map
  }, [levels])
  const requestBody = useMemo(() => JSON.stringify({
    demo, series: [...new Set(levels.filter(level => level.active).map(level => level.symbol + ':' + timeframeLabel(level.timeframe)))].sort(),
  }), [demo, levels])
  const [market, setMarket] = useState<MarketSnapshot | null>(null)
  const [clock, setClock] = useState(0)
  const [error, setError] = useState(false)
  const [filter, setFilter] = useState<keyof typeof statuses | ''>('')
  const [sectors, setSectors] = useState<string[]>([])
  const [limitEnabled, setLimitEnabled] = useState(false)
  const [max, setMax] = useState(5)
  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    let lastReceived = 0
    let lastServerTime = 0
    const clockTimer = setInterval(() => {
      if (lastReceived) setClock(lastServerTime + (Date.now() - lastReceived))
    }, 1000)
    async function load() {
      try {
        const response = await fetch('/api/market', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: requestBody, signal: controller.signal })
        if (!response.ok) throw new Error()
        const next: MarketSnapshot = await response.json()
        if (controller.signal.aborted) return
        lastReceived = Date.now()
        lastServerTime = next.now
        setMarket(next)
        setClock(next.now)
        setError(false)
        if (demo) {
          try { localStorage.setItem('chart-whispers:demo-market', JSON.stringify({ requestBody, next })) } catch {}
        }
      } catch {
        if (!controller.signal.aborted) {
          setError(true)
          if (demo) {
            try {
              const cached = JSON.parse(localStorage.getItem('chart-whispers:demo-market') ?? 'null')
              if (cached?.requestBody === requestBody) setMarket(cached.next as MarketSnapshot)
            } catch {}
          }
        }
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, demo ? 15_000 : 3000)
      }
    }
    void load()
    return () => { controller.abort(); clearTimeout(timer); clearInterval(clockTimer) }
  }, [demo, requestBody])
  const now = demo ? market?.now ?? 0 : clock
  const rows = rankStocks(catalog.flatMap(instrument => {
    const levels = groups.get(instrument.symbol)
    if (!levels) return []
    const raw = market?.quotes[instrument.symbol]
    const quote = raw ? toCoreQuote(raw) : null
    const barsFor = (tf: Timeframe) => market?.candles[instrument.symbol + ':' + timeframeLabel(tf)] ?? []
    const frames = [...new Set(levels.map(level => timeframeLabel(level.timeframe)))]
    const candles = frames.flatMap(barsFor)
    const atrs = new Map(frames.map(tf => [tf, atr(barsFor(tf), tf, now)]))
    const result = scan(levels, quote, candles, now, threshold,
      mode === 'atr' ? tf => atrs.get(timeframeLabel(tf)) ?? null : undefined)
    const chip = result.filters.broke_out_today ? 'Broke out' : result.filters.broke_down_today ? 'Broke down' :
      result.filters.in_zone ? 'In zone' : result.approaching ? 'Approaching' : 'Watching'
    return [{
      ...instrument, result, chip, distance: result.nearest?.distance ?? Infinity,
      level: levels.find(level => level.id === result.nearest?.id),
      price: acceptQuote(quote, now)?.price, expiry: market?.expiry[instrument.symbol],
    }]
  }))
  const visible = rows.filter(row => (!filter || row.result.filters[filter]) &&
    (!sectors.length || sectors.includes(row.sector)) && (!limitEnabled || row.distance <= max))
  const allSectors = [...new Set(rows.map(row => row.sector))].sort()
  return <section className="stack">
    <div className="page-head"><div><h1>Dashboard</h1><p>{visible.length} of {rows.length} symbols with active levels</p></div>
      <Link className="primary" href={demo ? '/demo/levels?add=1' : '/levels?add=1'}>Add level</Link></div>
    <div className="panel screen-filters">
      <label>Distance unit<select value={mode} onChange={e => setMode(e.target.value as WorkspaceData['distanceMode'])}>
        <option value="percent">Percent</option><option value="atr">ATR</option></select></label>
      <label>Status<select value={filter} onChange={e => setFilter(e.target.value as typeof filter)}>
        <option value="">All statuses</option>{Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <details className="sector-picker"><summary>Sectors{sectors.length ? ' (' + sectors.length + ')' : ''}</summary>
        {allSectors.map(sector => <label className="check" key={sector}><input type="checkbox" checked={sectors.includes(sector)}
          onChange={e => setSectors(e.target.checked ? [...sectors, sector] : sectors.filter(x => x !== sector))} />{sector}</label>)}</details>
      <div><label className="check"><input type="checkbox" checked={limitEnabled} onChange={e => setLimitEnabled(e.target.checked)} />
        Max distance · {max}{mode === 'percent' ? '%' : ' ATR'}</label>
        <input aria-label="Maximum distance" type="range" min={0} max={20} step={0.1} disabled={!limitEnabled} value={max} onChange={e => setMax(Number(e.target.value))} />
      </div>
    </div>
    {(!market || error || market.degraded) && <p role="status">{error || market?.degraded ? 'Some market data is unavailable.' : 'Loading market data…'}</p>}
    {!visible.length ? <p className="panel">{rows.length ? 'No symbols match those filters.' : 'Add an active level to start tracking a symbol.'}</p> :
      <div className="table-wrap panel"><table>
        <thead><tr><th>Symbol</th><th>LTP</th><th>Nearest level</th><th>Distance</th><th>Status</th><th>Lot size</th><th>Sector</th><th>Expiry</th></tr></thead>
        <tbody>{visible.map(row => <tr key={row.symbol} data-testid={'symbol-' + row.symbol}>
          <th scope="row">{row.symbol}<small>{row.name}</small></th>
          <td data-testid="ltp">{row.price === undefined ? 'Unavailable' : money.format(row.price)}</td>
          <td>{row.level ? <>{row.level.label}<small>{row.level.kind}{row.level.trend_role ? ' · ' + row.level.trend_role : ''}</small></> : '—'}</td>
          <td data-testid="distance">{Number.isFinite(row.distance) ? row.distance.toFixed(2) + (mode === 'percent' ? '%' : ' ATR') : '—'}</td>
          <td><span className={'chip ' + (row.chip === 'Watching' ? '' : 'signal')}>{row.chip}</span></td>
          <td>{row.lot}</td><td>{row.sector}</td><td>{row.expiry ? <time className="chip" dateTime={row.expiry}>{formatExpiry(row.expiry)}</time> : '—'}</td>
        </tr>)}</tbody>
      </table></div>}
  </section>
}
