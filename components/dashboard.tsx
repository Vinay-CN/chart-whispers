'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { article as MotionArticle } from 'motion/react-m'
import { timeframeLabel, type Instrument, type SavedLevel } from '../lib/workspace/model'
import { defaultFilters, filterRows, levelSeries, scanRows, type ScanFilters } from '../lib/workspace/scan'
import type { Activity } from '../lib/workspace/activity'
import type { WorkspaceData } from '../lib/db/levels'
import { SectorHeatmap } from './sector-heatmap'
import { ExpiryBadge, statusTone, formatChange, formatDistance, formatPrice, marketTone } from './market-format'
import { ActiveFilters, FilterDrawer } from './filter-drawer'
import { DistanceOptions, SectorOptions } from './scan-filters'
import { LevelEditor } from './level-editor'
import { LevelLadder, levelPrice } from './level-ladder'
import { FuturesChange } from './futures-oi'
import { useMarket } from './use-market'
import { UiIcon } from './ui-icon'
import { FlashPrice, StatusFade, TabUnderline, positionTransition, useNoMotion } from './ui-motion'

const clock = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false })
const tabs = [
  ['', 'All', 'All'], ['near_support', 'Near support', 'Support'], ['near_resistance', 'Near resistance', 'Resistance'],
  ['in_zone', 'In zone', 'In zone'], ['breakouts', 'Breakouts', 'Breakouts'],
] as const
const eventLabel = { approaching: 'Approaching', touched: 'Touched', broken: 'Broken' }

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
      <Link href={(demo ? '/demo' : '') + '/stats'}>View stats <span aria-hidden="true">→</span></Link>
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
  const reduced = useNoMotion()
  const { market, now, error } = useMarket(demo, levelSeries(levels))
  const rows = useMemo(() => scanRows(levels, catalog, market, now, mode, threshold), [levels, catalog, market, now, mode, threshold])
  const active = { ...filters, mode }
  const eligible = filterRows(rows, { ...active, status: '' })
  const isBreakout = (row: (typeof rows)[number]) => row.result.filters.broke_out_today || row.result.filters.broke_down_today
  const breakouts = eligible.filter(isBreakout)
  const allSectorRows = filterRows(rows, { ...active, sectors: [] })
  const visible = bothBreaks ? breakouts : filterRows(eligible, active)
  const order = visible.map(row => row.symbol).join(',')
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
        <div className="actions dashboard-filters">
          <details className="filter-popover" name="dashboard-filter">
            <summary className="filter-pill">{sectorLabel} <UiIcon name="chevron" /></summary>
            <div className="filter-popover-body"><SectorOptions value={active} change={change} sectors={allSectors} /></div>
          </details>
          <details className="filter-popover" name="dashboard-filter">
            <summary className="filter-pill">{distanceLabel} <UiIcon name="chevron" /></summary>
            <div className="filter-popover-body"><DistanceOptions value={active} change={change} /></div>
          </details>
          <Link className="add-level button" href={prefix + '/levels?add=1'}><UiIcon name="add" />Add level</Link>
          <FilterDrawer value={active} change={change} sectors={allSectors}>
            <Link className="add-level button mobile-add" href={prefix + '/levels?add=1'}>Add level</Link>
          </FilterDrawer>
        </div>
      </div>
      <div className="scan-toolbar">
        <div className="scan-tabs" role="group" aria-label="Level status">
          {tabs.map(([key, label, short]) => {
            const count = key === 'breakouts' ? breakouts.length : key ? eligible.filter(row => row.result.filters[key]).length : eligible.length
            return <button key={label} type="button" aria-pressed={selectedTab === key} onClick={() => {
              setFilters({ ...active, status: key === 'breakouts' ? '' : key })
              setBothBreaks(key === 'breakouts')
            }}><span className="tab-long">{label}</span><span className="tab-short">{short}</span> <span>{count}</span>
              {selectedTab === key && <TabUnderline group="scan-tab" />}
            </button>
          })}
        </div>
        <SectorHeatmap rows={bothBreaks ? allSectorRows.filter(isBreakout) : allSectorRows}
          selected={active.sectors} onChange={sectors => change({ ...active, sectors })} />
      </div>
      <ActiveFilters value={{ ...active, status: '' }} change={next => change({ ...next, status: active.status })} />
      {rows.length > 0 && (error || market?.degraded) &&
        <p className="market-message" role="status">Some market data is unavailable.</p>}
      {!visible.length ? <p className="panel">{rows.length ? 'No symbols match those filters.' : 'Add an active level to start tracking a symbol.'}</p> :
        <div className="dashboard-list" aria-busy={!market && !error}>{visible.map(row => {
          const status = !market && !error ? 'Loading…' : row.chip
          const at = row.quoteAt ?? now
          const url = prefix + '/chart/' + encodeURIComponent(row.symbol) + (row.level ? '?timeframe=' + timeframeLabel(row.level.timeframe) : '')
          return <MotionArticle className="dashboard-card" key={row.symbol} data-testid={'symbol-' + row.symbol}
            layout={reduced ? false : 'position'} layoutDependency={order} transition={{ layout: positionTransition }}>
            <Link className="dashboard-row" href={url} prefetch={false}>
              <div className="dashboard-identity">
                <span className={'symbol-avatar avatar-' + (row.symbol.charCodeAt(0) % 3)} aria-hidden="true">{row.symbol.slice(0, 2)}</span>
                <div><h2>{row.symbol}</h2><small>{row.name} · Lot {row.lot}</small>
                  <small className="dashboard-sector"><span>{row.sector}</span><ExpiryBadge date={row.expiry} /></small></div>
              </div>
              <div className="dashboard-middle">
                <div className="dashboard-signal"><StatusFade status={status}>
                  <span className={'signal-dot signal-' + statusTone(status)} /><span className="signal-label">{status}</span>
                </StatusFade>
                  <span className="dashboard-nearest">
                    {row.level && <strong>{row.level.label} {levelPrice(row.level, at)}</strong>}
                    <span className={'distance-pill market-' + row.side} data-testid="distance">{formatDistance(row.distance, mode)}</span>
                  </span>
                </div>
                <LevelLadder levels={row.levels} at={at} price={row.price} />
              </div>
              <div className="dashboard-quote"><FlashPrice price={row.price} live={row.quoteAt !== undefined && market?.isOpen !== false}
                testId="ltp">{formatPrice(row.price)}</FlashPrice>
                {row.change !== undefined && <span className={'market-' + marketTone(row.change)} title="Change from previous close">{formatChange(row.change)}</span>}
                <FuturesChange samples={row.futuresOi} now={now} /></div>
            </Link>
            <details className="row-levels">
              <summary><span>All levels ({row.levels.length})</span> <UiIcon name="chevron" /></summary>
              <small className="mobile-contract">Lot {row.lot} · Expiry <ExpiryBadge date={row.expiry} /></small>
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
          </MotionArticle>
        })}</div>}
    </div>
    <DashboardActivity activity={activity} demo={demo} />
  </section>
}
