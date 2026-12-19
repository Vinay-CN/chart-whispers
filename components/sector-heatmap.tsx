import type { ScanRow } from '../lib/workspace/scan'
import { UiIcon } from './ui-icon'

export function groupRows(rows: ScanRow[], group: boolean) {
  const map = new Map<string, ScanRow[]>()
  for (const row of rows) {
    const sector = group ? row.sector : ''
    const existing = map.get(sector)
    if (existing) existing.push(row)
    else map.set(sector, [row])
  }
  return map
}

export function SectorHeatmap({ rows, selected, onChange }: {
  rows: ScanRow[]; selected: string[]; onChange: (sectors: string[]) => void
}) {
  const active = groupRows(rows, true)
  const sectors = [...active].map(([sector, group]) => {
    const near = group.filter(row => row.result.filters.near_support || row.result.filters.near_resistance || row.result.filters.in_zone).length
    return { sector, near, active: group.length }
  }).sort((a, b) => b.near - a.near || b.active - a.active || a.sector.localeCompare(b.sector))
  if (!sectors.length) return null
  return <details className="panel heatmap" aria-label="Sector proximity heatmap">
    <summary><UiIcon name="board" />Sector proximity<UiIcon name="chevron" /></summary>
    <small>Near levels / matching symbols</small>
    <div className="heat-tiles">{sectors.map(({ sector, near, active }) => <button key={sector}
      className="heat-tile" aria-pressed={selected.includes(sector)}
      style={{ '--heat': (6 + 26 * near / active) + '%' } as React.CSSProperties}
      onClick={() => onChange(selected.length === 1 && selected[0] === sector ? [] : [sector])}>
      <span>{sector}</span><strong>{near}/{active}</strong>
    </button>)}</div>
  </details>
}
