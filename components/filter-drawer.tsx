'use client'

import { useId, useRef } from 'react'
import { statuses, type ScanFilters as Filters } from '../lib/workspace/scan'
import { UiIcon } from './ui-icon'
import { ScanFilters } from './scan-filters'

export function FilterDrawer({ value, change, sectors, children, count }: {
  value: Filters; change: (next: Filters) => void; sectors: string[]; children?: React.ReactNode; count?: number
}) {
  const drawer = useRef<HTMLDialogElement>(null)
  const title = useId()
  return <>
    <button className="filter-trigger" type="button" aria-label="Filters" title="Filters" aria-haspopup="dialog" onClick={() => drawer.current?.showModal()}>
      <UiIcon name="filters" /><span>{count === undefined ? 'Filters' : 'Filters · ' + count}</span>
    </button>
    <dialog className="filter-drawer" ref={drawer} aria-labelledby={title} onClick={event => {
      if (event.target === drawer.current) drawer.current.close()
    }}>
      <div className="drawer-body stack">
        <div className="page-head"><h2 id={title}>Filters</h2>
          <form method="dialog"><button className="primary">Done</button></form></div>
        <ScanFilters value={value} change={change} sectors={sectors}>{children}</ScanFilters>
      </div>
    </dialog>
  </>
}

export function ActiveFilters({ value, change }: { value: Filters; change: (next: Filters) => void }) {
  const { status, sectors, limitEnabled, max, mode } = value
  const chips = [
    ...(status ? [{ key: 'status', label: statuses[status], clear: () => change({ ...value, status: '' }) }] : []),
    ...sectors.map(sector => ({ key: sector, label: sector, clear: () => change({ ...value, sectors: sectors.filter(s => s !== sector) }) })),
    ...(limitEnabled ? [{ key: 'distance', label: '≤ ' + max + (mode === 'atr' ? ' ATR' : '%'),
      clear: () => change({ ...value, limitEnabled: false }) }] : []),
  ]
  return chips.length > 0 ? <div className="actions filter-chips" aria-label="Active filters">
    {chips.map(chip => <button type="button" className="chip filter-chip" key={chip.key}
      aria-label={'Remove filter ' + chip.label} onClick={chip.clear}>{chip.label} <span aria-hidden="true">×</span></button>)}
  </div> : null
}
