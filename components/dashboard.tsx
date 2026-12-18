'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { boundsAt } from '../lib/core'
import { timeframeLabel, type Instrument, type SavedLevel } from '../lib/workspace/model'
import { defaultFilters, filterRows, levelSeries, scanRows, type ScanFilters } from '../lib/workspace/scan'
import type { WorkspaceData } from '../lib/db/levels'
import { ExpiryBadge, formatDistance, formatPrice } from './market-format'
import { ActiveFilters, FilterDrawer } from './filter-drawer'
import { LevelEditor } from './level-editor'
import { useMarket } from './use-market'

function levelPrice(level: SavedLevel, at: number) {
  const bounds = level.kind === 'trendline' && at ? boundsAt(level, at) : null
  if (level.kind === 'trendline') return bounds ? formatPrice(bounds.low) : 'Projection unavailable'
  if (level.low === level.high) return formatPrice(level.low)
  const compact = (price: number) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(price)
  return '₹' + compact(level.low) + '–' + compact(level.high)
}

export function Dashboard({ levels, catalog, mode, threshold, setMode, demo, busy, persist, remove, run }: {
  levels: SavedLevel[]; catalog: Instrument[]; mode: WorkspaceData['distanceMode']; threshold: number
  setMode: (mode: WorkspaceData['distanceMode']) => void; demo: boolean; busy: boolean
  persist: (levels: SavedLevel[]) => Promise<void>; remove: (id: string) => Promise<void>
  run: (action: () => Promise<void>) => Promise<boolean>
}) {
  const [filters, setFilters] = useState(defaultFilters)
  const [editing, setEditing] = useState<SavedLevel | null>(null)
  const { market, now, error } = useMarket(demo, levelSeries(levels))
  const rows = useMemo(() => scanRows(levels, catalog, market, now, mode, threshold), [levels, catalog, market, now, mode, threshold])
  const active = { ...filters, mode }
  const visible = filterRows(rows, active)
  const allSectors = [...new Set(rows.map(row => row.sector))].sort()
  function change(next: ScanFilters) {
    setFilters(next)
    if (next.mode !== mode) setMode(next.mode)
  }

  return <section className="stack dashboard">
    <div className="page-head"><div><h1>Dashboard</h1><p>{visible.length} {visible.length === 1 ? 'symbol' : 'symbols'}</p></div>
      <div className="actions"><FilterDrawer value={active} change={change} sectors={allSectors} />
        <Link className="primary" href={demo ? '/demo/levels?add=1' : '/levels?add=1'}>Add level</Link></div></div>
    <ActiveFilters value={active} change={change} />
    {rows.length > 0 && (!market || error || market.degraded) &&
      <p role="status">{error || market?.degraded ? 'Some market data is unavailable.' : 'Loading prices…'}</p>}
    {!visible.length ? <p className="panel">{rows.length ? 'No symbols match those filters.' : 'Add an active level to start tracking a symbol.'}</p> :
      <div className="dashboard-list">{visible.map(row => {
        const at = row.quoteAt ?? now
        const tone = row.change === undefined || row.change === 0 ? 'flat' : row.change > 0 ? 'up' : 'down'
        return <article className="panel dashboard-card" key={row.symbol} data-testid={'symbol-' + row.symbol}>
          <div className="dashboard-row">
            <div className="dashboard-identity"><h2>{row.symbol}</h2><small>{row.name}</small>
              <small>{row.sector} · Lot {row.lot}{row.expiry && <> · <ExpiryBadge date={row.expiry} /></>}</small></div>
            <div className="dashboard-quote"><strong data-testid="ltp">{formatPrice(row.price)}</strong>
              {row.change !== undefined && <span className={'market-' + tone} title="Change from previous close">
                {row.change > 0 ? '+' : ''}{row.change.toFixed(2)}%
              </span>}</div>
            <div className="dashboard-nearest"><small>Nearest level</small>
              {row.level ? <strong>{row.level.label} {levelPrice(row.level, at)}</strong> : <span>—</span>}</div>
            <div className="dashboard-signals">
              <span className={'chip distance-pill market-' + row.side} data-testid="distance">{formatDistance(row.distance, mode)}</span>
              <span className={'chip market-' + (row.chip === 'Broke out' ? 'up' : row.chip === 'Broke down' ? 'down' : 'flat')}>{row.chip}</span>
            </div>
          </div>
          <div className="actions level-chips">{row.levels.filter(level => level.id !== row.level?.id).map(level =>
            <span className="chip" key={level.id}>{level.label} {levelPrice(level, at)}</span>)}</div>
          <details className="row-levels">
            <summary>All levels ({row.levels.length})</summary>
            <ul>{row.levels.map(level => <li key={level.id}>
              <span><strong>{level.label} {levelPrice(level, at)}</strong>
                <small>{level.kind}{level.trend_role ? ' · ' + level.trend_role : ''} · {timeframeLabel(level.timeframe)}</small></span>
              <div className="actions"><button type="button" aria-label={'Edit ' + level.label} disabled={busy} onClick={() => setEditing(level)}>Edit</button>
                <button type="button" aria-label={'Delete ' + level.label} className="danger" disabled={busy} onClick={() => {
                  if (window.confirm('Delete ' + level.symbol + ' ' + level.label + '?')) void run(() => remove(level.id))
                }}>Delete</button></div>
            </li>)}</ul>
            {editing?.symbol === row.symbol && <LevelEditor key={editing.id} catalog={catalog} editing={editing} busy={busy}
              cancel={() => setEditing(null)} save={async level => {
                if (await run(() => persist([level]))) setEditing(null)
              }} />}
          </details>
        </article>
      })}</div>}
  </section>
}
