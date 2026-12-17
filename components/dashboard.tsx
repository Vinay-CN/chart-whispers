'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { type Instrument, type SavedLevel } from '../lib/workspace/model'
import { defaultFilters, filterRows, levelSeries, scanRows } from '../lib/workspace/scan'
import type { WorkspaceData } from '../lib/db/levels'
import { ExpiryBadge, formatDistance, formatPrice } from './market-format'
import { ScanFilters } from './scan-filters'
import { useMarket } from './use-market'

export function Dashboard({ levels, catalog, mode, threshold, setMode, demo }: {
  levels: SavedLevel[]; catalog: Instrument[]; mode: WorkspaceData['distanceMode']; threshold: number
  setMode: (mode: WorkspaceData['distanceMode']) => void; demo: boolean
}) {
  const [filters, setFilters] = useState(defaultFilters)
  const { market, now, error } = useMarket(demo, levelSeries(levels))
  const rows = useMemo(() => scanRows(levels, catalog, market, now, mode, threshold), [levels, catalog, market, now, mode, threshold])
  const visible = filterRows(rows, { ...filters, mode })
  const allSectors = [...new Set(rows.map(row => row.sector))].sort()
  return <section className="stack">
    <div className="page-head"><div><h1>Dashboard</h1><p>{visible.length} of {rows.length} symbols with active levels</p></div>
      <Link className="primary" href={demo ? '/demo/levels?add=1' : '/levels?add=1'}>Add level</Link></div>
    <ScanFilters value={{ ...filters, mode }} change={next => {
      setFilters(next)
      if (next.mode !== mode) setMode(next.mode)
    }} sectors={allSectors} />
    {rows.length > 0 && (!market || error || market.degraded) &&
      <p role="status">{error || market?.degraded ? 'Some market data is unavailable.' : 'Loading market data…'}</p>}
    {!visible.length ? <p className="panel">{rows.length ? 'No symbols match those filters.' : 'Add an active level to start tracking a symbol.'}</p> :
      <div className="table-wrap panel"><table>
        <thead><tr><th>Symbol</th><th>LTP</th><th>Nearest level</th><th>Distance</th><th>Status</th><th>Lot size</th><th>Sector</th><th>Expiry</th></tr></thead>
        <tbody>{visible.map(row => <tr key={row.symbol} data-testid={'symbol-' + row.symbol}>
          <th scope="row">{row.symbol}<small>{row.name}</small></th>
          <td data-testid="ltp">{formatPrice(row.price)}</td>
          <td>{row.level ? <>{row.level.label}<small>{row.level.kind}{row.level.trend_role ? ' · ' + row.level.trend_role : ''}</small></> : '—'}</td>
          <td data-testid="distance">{formatDistance(row.distance, mode)}</td>
          <td><span className={'chip ' + (row.chip === 'Watching' ? '' : 'signal')}>{row.chip}</span></td>
          <td>{row.lot}</td><td>{row.sector}</td><td><ExpiryBadge date={row.expiry} /></td>
        </tr>)}</tbody>
      </table></div>}
  </section>
}
