'use client'

import { statuses, type ScanFilters as Filters } from '../lib/workspace/scan'

type FilterControls = { value: Filters; change: (value: Filters) => void }

export function SectorOptions({ value, change, sectors }: FilterControls & { sectors: string[] }) {
  return <div className="sector-options">
    {value.sectors.length > 0 && <button type="button" onClick={() => change({ ...value, sectors: [] })}>Clear sectors</button>}
    {sectors.map(sector => <label className="check" key={sector}><input type="checkbox" checked={value.sectors.includes(sector)}
      onChange={e => change({ ...value, sectors: e.target.checked ? [...value.sectors, sector] : value.sectors.filter(x => x !== sector) })} />{sector}</label>)}
  </div>
}

export function DistanceOptions({ value, change }: FilterControls) {
  return <div className="distance-options">
    <label>Distance unit<select value={value.mode} onChange={e => change({ ...value, mode: e.target.value as Filters['mode'] })}>
      <option value="percent">Percent</option><option value="atr">ATR</option></select></label>
    <label className="check"><input type="checkbox" checked={value.limitEnabled}
      onChange={e => change({ ...value, limitEnabled: e.target.checked })} />
      Max distance · {value.max}{value.mode === 'percent' ? '%' : ' ATR'}</label>
    <input aria-label="Maximum distance" type="range" min={0} max={20} step={0.1} disabled={!value.limitEnabled}
      value={value.max} onChange={e => change({ ...value, max: Number(e.target.value) })} />
  </div>
}

export function ScanFilters({ value, change, sectors, children }: FilterControls & {
  sectors: string[]; children?: React.ReactNode
}) {
  return <div className="panel screen-filters">
    <label>Status<select value={value.status} onChange={e => change({ ...value, status: e.target.value as Filters['status'] })}>
      <option value="">All statuses</option>{Object.entries(statuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    <details className="sector-picker"><summary>Sectors{value.sectors.length ? ' (' + value.sectors.length + ')' : ''}</summary>
      <SectorOptions {...{ value, change, sectors }} />
    </details>
    <DistanceOptions {...{ value, change }} />
    {children}
  </div>
}
