'use client'

import { useMemo, useState, type CSSProperties } from 'react'
import Link from 'next/link'
import { boundsAt } from '../lib/core'
import { timeframeLabel, type Instrument, type SavedLevel } from '../lib/workspace/model'
import { defaultFilters, filterRows, levelSeries, scanRows, type ScanFilters } from '../lib/workspace/scan'
import type { Activity } from '../lib/workspace/activity'
import type { WorkspaceData } from '../lib/db/levels'
import { ExpiryBadge, formatChange, formatDistance, formatPrice, marketTone } from './market-format'
import { ActiveFilters, FilterDrawer } from './filter-drawer'
import { DistanceOptions, SectorOptions } from './scan-filters'
import { LevelEditor } from './level-editor'
import { useMarket } from './use-market'
import { UiIcon } from './ui-icon'

const compact = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 })
const clock = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false })
const tabs = [
  ['', 'All', 'All'], ['near_support', 'Near support', 'Support'], ['near_resistance', 'Near resistance', 'Resistance'],
  ['in_zone', 'In zone', 'In zone'], ['breakouts', 'Breakouts', 'Breakouts'],
] as const
const eventLabel = { approaching: 'Approaching', touched: 'Touched', broken: 'Broken' }

function levelPrice(level: SavedLevel, at: number) {
  const bounds = at || level.kind !== 'trendline' ? boundsAt(level, at) : null
  if (!bounds) return 'Projection unavailable'
  return bounds.low === bounds.high ? formatPrice(bounds.low) : '₹' + compact.format(bounds.low) + '–' + compact.format(bounds.high)
}

function LevelLadder({ levels, at, price }: { levels: SavedLevel[]; at: number; price?: number }) {
  const entries = levels.flatMap(level => {
    if (!at && level.kind === 'trendline') return []
    const bounds = boundsAt(level, at)
    if (!bounds) return []
    return [{ level, role: bounds.role, center: bounds.low + (bounds.high - bounds.low) / 2 }]
  }).sort((a, b) => a.center - b.center || a.level.id.localeCompare(b.level.id))
  if (!entries.length) return null
  const markers = entries.length <= 4 ? entries : entries.filter(({ level }) => ['S2', 'S1', 'R1', 'R2'].includes(level.label)).slice(0, 4)
  const ladder = markers.length ? markers : entries.slice(0, 4)
  const extras = entries.filter(entry => !ladder.includes(entry))
  const tickPosition = (index: number) => (index + .5) * 100 / ladder.length
  function pricePosition(value: number) {
    if (value < ladder[0].center) return 0
    const next = ladder.findIndex(entry => entry.center >= value)
    if (next < 0) return 100
    if (next === 0) return tickPosition(0)
    const left = ladder[next - 1].center
    const fraction = (value - left) / (ladder[next].center - left)
    return tickPosition(next - 1) + fraction * (tickPosition(next) - tickPosition(next - 1))
  }
  return <div className="level-ladder level-chips">
    <div className="ladder-track" aria-hidden="true">
      {ladder.map(({ level, role }, index) => <i className={'ladder-tick tone-' + role} key={level.id} style={{ left: tickPosition(index) + '%' }} />)}
      {price !== undefined && <b className="ladder-current" style={{ left: pricePosition(price) + '%' }} />}
    </div>
    <div className="ladder-values" style={{ '--ladder-size': ladder.length } as CSSProperties}>
      {[...ladder, ...extras].map(({ level, role }) => <span className={'tone-' + role} key={level.id} title={level.label + ' ' + levelPrice(level, at)}>
        <strong>{level.label}</strong>{' '}{levelPrice(level, at)}
      </span>)}
    </div>
    {price !== undefined && <span className="sr-only">Current price {formatPrice(price)}</span>}
  </div>
}

function DashboardActivity({ activity, demo }: { activity: Activity; demo: boolean }) {
  const percent = activity.outcomes?.rate == null ? null : Math.round(activity.outcomes.rate * 100)
  return <aside className="dashboard-sidebar" aria-label="Level activity">
    <section className="summary-card">
      <h2>Alerts today</h2>
      {demo && <small>Example alerts</small>}
      {!activity.alerts ? <p className="muted">Alert history is unavailable.</p> : !activity.alerts.length ? <p className="muted">No alerts today.</p> :
        <ol className="alert-timeline">{activity.alerts.map(alert => <li key={alert.id}>
          <span className={'signal-dot signal-' + alert.kind} />
          <div><strong>{alert.symbol}{alert.label && ' · ' + alert.label}</strong>
            <small>{eventLabel[alert.kind]} · {formatPrice(alert.price)}</small></div>
          <time dateTime={new Date(alert.at).toISOString()}>{clock.format(alert.at)}</time>
        </li>)}</ol>}
      <Link href={(demo ? '/demo' : '') + '/alerts'}>All alerts <span aria-hidden="true">→</span></Link>
    </section>
    <section className="summary-card level-summary">
      <h2>How your levels held</h2>
      <small>{demo ? 'Example results · Last 30 sessions' : 'Last 30 sessions'}</small>
      {percent === null ? <p className="muted">{activity.outcomes ? 'No resolved levels yet.' : 'Level stats are unavailable.'}</p> :
        <><strong className="hit-rate">{percent}%</strong>
          <div className="hit-track" role="progressbar" aria-label="Hit rate" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
            <b style={{ width: percent + '%' }} />
          </div><small>{activity.outcomes?.held} of {activity.outcomes?.total} resolved levels held</small></>}
    </section>
  </aside>
}

export function Dashboard({ levels, catalog, mode, threshold, setMode, demo, activity, busy, persist, remove, run }: {
  levels: SavedLevel[]; catalog: Instrument[]; mode: WorkspaceData['distanceMode']; threshold: number
  setMode: (mode: WorkspaceData['distanceMode']) => void; demo: boolean; activity: Activity; busy: boolean
  persist: (levels: SavedLevel[]) => Promise<void>; remove: (id: string) => Promise<void>
  run: (action: () => Promise<void>) => Promise<boolean>
}) {
  const [filters, setFilters] = useState(defaultFilters)
  const [bothBreaks, setBothBreaks] = useState(false)
  const [editing, setEditing] = useState<SavedLevel | null>(null)
  const { market, now, error } = useMarket(demo, levelSeries(levels))
  const rows = useMemo(() => scanRows(levels, catalog, market, now, mode, threshold), [levels, catalog, market, now, mode, threshold])
  const active = { ...filters, mode }
  const eligible = filterRows(rows, { ...active, status: '' })
  const breakouts = eligible.filter(row => row.result.filters.broke_out_today || row.result.filters.broke_down_today)
  const visible = bothBreaks ? breakouts : filterRows(eligible, active)
  const allSectors = [...new Set(rows.map(row => row.sector))].sort()
  const selectedTab = bothBreaks || active.status === 'broke_out_today' || active.status === 'broke_down_today' ? 'breakouts' : active.status
  const prefix = demo ? '/demo' : ''
  function change(next: ScanFilters) {
    if (next.status !== filters.status) setBothBreaks(false)
    setFilters(next)
    if (next.mode !== mode) setMode(next.mode)
  }
  const sectorLabel = filters.sectors.length === 1 ? filters.sectors[0] : filters.sectors.length ? filters.sectors.length + ' sectors' : 'All sectors'
  const distanceLabel = filters.limitEnabled ? 'Within ' + filters.max + (mode === 'atr' ? ' ATR' : '%') : 'Any distance'

  return <section className="dashboard">
    <div className="dashboard-main">
      <div className="page-head dashboard-heading">
        <div className="dashboard-title"><h1>Near your levels</h1><small>{visible.length} {visible.length === 1 ? 'symbol' : 'symbols'}</small></div>
        <div className="actions"><Link className="add-level button" href={prefix + '/levels?add=1'}>Add level</Link></div>
      </div>
      <div className="scan-toolbar">
        <div className="scan-tabs" role="group" aria-label="Level status">
          {tabs.map(([key, label, short]) => {
            const count = key === 'breakouts' ? breakouts.length : key ? eligible.filter(row => row.result.filters[key]).length : eligible.length
            return <button key={label} type="button" aria-pressed={selectedTab === key} onClick={() => {
              setFilters({ ...active, status: key === 'breakouts' ? '' : key })
              setBothBreaks(key === 'breakouts')
            }}><span className="tab-long">{label}</span><span className="tab-short">{short}</span> <span>{count}</span></button>
          })}
        </div>
        <div className="actions dashboard-filters">
          <details className="filter-popover" name="dashboard-filter">
            <summary className="filter-pill">{sectorLabel} <UiIcon name="chevron" /></summary>
            <div className="filter-popover-body"><SectorOptions value={active} change={change} sectors={allSectors} /></div>
          </details>
          <details className="filter-popover" name="dashboard-filter">
            <summary className="filter-pill">{distanceLabel} <UiIcon name="chevron" /></summary>
            <div className="filter-popover-body"><DistanceOptions value={active} change={change} /></div>
          </details>
          <FilterDrawer value={active} change={change} sectors={allSectors}>
            <Link className="add-level button mobile-add" href={prefix + '/levels?add=1'}>Add level</Link>
          </FilterDrawer>
        </div>
      </div>
      <ActiveFilters value={{ ...active, status: '' }} change={next => change({ ...next, status: active.status })} />
      {rows.length > 0 && (!market || error || market.degraded) &&
        <p className="market-message" role="status">{error || market?.degraded ? 'Some market data is unavailable.' : 'Loading prices…'}</p>}
      {!visible.length ? <p className="panel">{rows.length ? 'No symbols match those filters.' : 'Add an active level to start tracking a symbol.'}</p> :
        <div className="dashboard-list">{visible.map(row => {
          const at = row.quoteAt ?? now
          const signal = row.chip === 'Approaching' ? 'approaching' : row.chip === 'Broke down' ? 'broken' : row.chip === 'Watching' ? 'watching' : 'touched'
          const url = prefix + '/chart/' + encodeURIComponent(row.symbol) + (row.level ? '?timeframe=' + timeframeLabel(row.level.timeframe) : '')
          return <article className="dashboard-card" key={row.symbol} data-testid={'symbol-' + row.symbol}>
            <Link className="dashboard-row" href={url} prefetch={false}>
              <div className="dashboard-identity">
                <span className={'symbol-avatar avatar-' + (row.symbol.charCodeAt(0) % 3)} aria-hidden="true">{row.symbol.slice(0, 2)}</span>
                <div><h2>{row.symbol}</h2><small>{row.name} · Lot {row.lot}</small>
                  <small>{row.sector}{row.expiry && <> · <ExpiryBadge date={row.expiry} /></>}</small></div>
              </div>
              <div className="dashboard-middle">
                <div className="dashboard-signal"><span className={'signal-dot signal-' + signal} />
                  <span className="signal-label">{row.chip}</span>
                  {row.level && <strong>{row.level.label} {levelPrice(row.level, at)}</strong>}
                  <span className={'distance-pill market-' + row.side} data-testid="distance">{formatDistance(row.distance, mode)}</span>
                </div>
                <LevelLadder levels={row.levels} at={at} price={row.price} />
              </div>
              <div className="dashboard-quote"><strong data-testid="ltp">{formatPrice(row.price)}</strong>
                {row.change !== undefined && <span className={'market-' + marketTone(row.change)} title="Change from previous close">{formatChange(row.change)}</span>}</div>
            </Link>
            <details className="row-levels">
              <summary><span>All levels ({row.levels.length})</span> <UiIcon name="chevron" /></summary>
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
    </div>
    <DashboardActivity activity={activity} demo={demo} />
  </section>
}
