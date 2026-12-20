'use client'

import Link from 'next/link'
import { useState } from 'react'
import { acceptQuote } from '../lib/core'
import { aggregateStats, recentSessionRange, staleLevel, statsDimensions, type Counts } from '../lib/core/stats'
import type { JournalEntry } from '../lib/db/levels'
import { toCoreQuote } from '../lib/providers/types'
import type { Activity } from '../lib/workspace/activity'
import type { StatsHistory } from '../lib/workspace/stats'
import type { Instrument, SavedLevel } from '../lib/workspace/model'
import { BacktestPanel, formatRate, type BacktestAccess } from './backtest-panel'
import { useMarket } from './use-market'

const titles = { label: 'By level label', kind: 'By kind', timeframe: 'By timeframe', sector: 'By sector', symbol: 'By stock' }
const date = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' })
type StockSort = 'symbol' | 'rate' | 'total'
type Row = Counts & { key: string }

function RateBar({ counts }: { counts: Counts }) {
  return <div className="rate-track" aria-hidden="true">
    <span style={{ width: (counts.rate ?? 0) * 100 + '%' }} />
  </div>
}

function Breakdown({ title, rows, stock, prefix }: { title: string; rows: Row[]; stock?: boolean; prefix: string }) {
  const [sort, setSort] = useState<{ key: StockSort; descending: boolean }>({ key: 'total', descending: true })
  const ordered = stock ? [...rows].sort((a, b) => {
    const difference = sort.key === 'symbol' ? a.key.localeCompare(b.key) : sort.key === 'rate'
      ? (a.rate ?? -1) - (b.rate ?? -1) : a.total - b.total
    return difference * (sort.descending ? -1 : 1) || a.key.localeCompare(b.key)
  }) : rows
  function heading(label: string, key: StockSort) {
    return <th scope="col" aria-sort={sort.key === key ? sort.descending ? 'descending' : 'ascending' : undefined}>
      <button type="button" onClick={() => setSort({ key, descending: sort.key === key ? !sort.descending : key !== 'symbol' })}>
        {label}{key === sort.key && <span aria-hidden="true">{sort.descending ? ' ↓' : ' ↑'}</span>}
      </button>
    </th>
  }
  return <section className={'summary-card stats-table' + (stock ? ' stats-wide' : '')}>
    <h2>{title}</h2>
    {rows.length ? <table>
      <thead><tr>{stock ? heading('Stock', 'symbol') : <th scope="col">Group</th>}
        {stock ? heading('Resolved', 'total') : <th scope="col">Resolved</th>}
        {stock ? heading('Hit rate', 'rate') : <th scope="col">Hit rate</th>}</tr></thead>
      <tbody>{ordered.map(row => <tr key={row.key}>
        <th scope="row">{stock ? <Link href={prefix + '/chart/' + encodeURIComponent(row.key)}>{row.key}</Link> : row.key}</th>
        <td aria-label={row.respected + ' respected of ' + row.total + ' resolved'}>{row.respected}/{row.total}</td>
        <td><div className="rate-cell"><RateBar counts={row} /><span>{formatRate(row.rate)}</span></div></td>
      </tr>)}</tbody>
    </table> : <p className="muted">No resolved outcomes.</p>}
  </section>
}

function StaleLevels({ demo, levels, busy, review, prefix, interval }: {
  demo: boolean; levels: SavedLevel[]; busy: boolean; review: (level: SavedLevel, deactivate: boolean) => void; prefix: string; interval: number
}) {
  const active = levels.filter(level => level.active)
  const { market, now, error } = useMarket(demo, active.map(level => level.symbol + ':1D'), 'quotes')
  const [openedAt] = useState(() => Date.now())
  const reviewClock = demo ? openedAt : now || openedAt
  const rows = active.flatMap(level => {
    const quote = market?.quotes[level.symbol]
    const accepted = acceptQuote(quote ? toCoreQuote(quote) : null, now, undefined, market?.calendar)
    const stale = staleLevel(level, level.lastReviewedAt ?? level.createdAt ?? null, reviewClock, accepted ?? market?.closedPrices?.[level.symbol] ?? null, interval, market?.calendar)
    return stale ? [{ level, ...stale }] : []
  })
  const unavailable = active.some(level => {
    const quote = market?.quotes[level.symbol]
    if (market?.closedPrices?.[level.symbol]) return false
    return !quote || !acceptQuote(toCoreQuote(quote), now, undefined, market?.calendar)
  })
  return <section className="summary-card stale-levels">
    <h2>Stale levels</h2>
    <small>Active levels due for review after {interval} {interval === 1 ? 'day' : 'days'}, or more than 10% from price. <Link href={prefix + '/settings'}>Review interval</Link></small>
    {market?.isOpen === false && <small>Market closed · distances use the last available close.</small>}
    {(error || unavailable) && <small>Distance is unavailable for levels without a fresh quote.</small>}
    {rows.length ? <ul>{rows.map(({ level, reviewDue, far, distance }) => <li key={level.id}>
      <div><Link href={prefix + '/chart/' + encodeURIComponent(level.symbol) + '#level-' + level.id}>{level.symbol} · {level.label}</Link>
        <small>{[reviewDue && 'Review due', far && distance !== null && distance.toFixed(1) + '% from price'].filter(Boolean).join(' · ')}</small>
      </div>
      <div className="actions">
        <button type="button" disabled={busy} onClick={() => review(level, false)}>Mark reviewed</button>
        <button type="button" disabled={busy} onClick={() => review(level, true)}>Deactivate</button>
      </div>
    </li>)}</ul> : <p className="muted">No active levels need review.</p>}
  </section>
}

export function StatsPage({ history, levels, catalog, demo, busy, review, access, activity, journal, interval }: {
  interval: number
  history: StatsHistory; levels: SavedLevel[]; catalog: Instrument[]; demo: boolean; busy: boolean
  review: (level: SavedLevel, deactivate: boolean) => void; access: BacktestAccess; activity?: Activity; journal: JournalEntry[]
}) {
  const [window, setWindow] = useState(30)
  const stats = history.samples && aggregateStats(history.samples, recentSessionRange(history.now, window, history.calendar), history.calendar)
  const prefix = demo ? '/demo' : ''
  const entries = journal.flatMap(entry => {
    const level = levels.find(level => level.id === entry.level_id)
    return level ? [{ ...entry, level }] : []
  }).slice(0, 5)
  return <div className="stats-page">
    <header className="stats-title">
      <div><h1>Stats</h1><p className="muted">These stats describe how your own levels behaved. They are for review only and are not trading advice.</p></div>
      <a className="button" href="#historical-backtest">Test my levels on history</a>
    </header>
    <section className="summary-card stats-headline" aria-labelledby="stats-headline">
      <div className="page-head"><div><h2 id="stats-headline">How your levels held</h2>
        <small>{demo ? 'Example outcomes · ' : ''}Last {window} trading sessions</small></div>
        <div className="stats-window" role="group" aria-label="Trading sessions">{[7, 30, 90].map(count => <button type="button"
          key={count} aria-pressed={window === count} onClick={() => setWindow(count)}>{count}</button>)}</div>
      </div>
      {stats ? stats.overall.total ? <div aria-live="polite">
        <strong className="hit-rate" data-testid="overall-hit-rate">{formatRate(stats.overall.rate)}</strong>
        <p className="muted">{stats.overall.respected} respected · {stats.overall.broken} broken · {stats.overall.total} resolved</p>
        <RateBar counts={stats.overall} />
      </div> : <p className="muted" role="status">No resolved outcomes in this window.</p> :
        <p role="status">Could not load outcome history. Reload to retry.</p>}
    </section>
    {stats && <div className="stats-breakdowns">{statsDimensions.map(dimension => <Breakdown
      key={dimension} title={titles[dimension]} rows={stats.by[dimension]} prefix={prefix} stock={dimension === 'symbol'} />)}</div>}
    <StaleLevels {...{ demo, levels, busy, review, prefix, interval }} />
    <BacktestPanel {...{ demo, levels, catalog, access }} />
    <div className="stats-breakdowns">
      <section className="summary-card stats-context">
        <h2>Recent level activity</h2>
        {activity?.alerts?.length ? <ul>{activity.alerts.map(alert => <li key={alert.id}>
          <Link href={prefix + '/chart/' + encodeURIComponent(alert.symbol)}>{alert.symbol} {alert.label}</Link>
          <small>{alert.kind} · {date.format(alert.at)}</small>
        </li>)}</ul> : <p className="muted">{activity?.alerts ? 'No recent activity.' : 'Activity is unavailable.'}</p>}
        <Link href={prefix + '/alerts'}>View alert history →</Link>
      </section>
      <section className="summary-card stats-context">
        <h2>Recent journal notes</h2>
        {entries.length ? <ul>{entries.map(entry => <li key={entry.id}>
          <Link href={prefix + '/chart/' + encodeURIComponent(entry.level.symbol)}>{entry.level.symbol} · {entry.level.label}</Link>
          <small>{date.format(Date.parse(entry.created_at))}</small><p>{entry.note}</p>
        </li>)}</ul> : <p className="muted">No journal notes to show.</p>}
      </section>
    </div>
  </div>
}
