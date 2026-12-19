'use client'

import { useRef, useState } from 'react'
import { MotionSheet } from './motion-sheet'
import { statuses, type ScanFilters as Filters } from '../lib/workspace/scan'
import { UiIcon } from './ui-icon'
import { ScanFilters } from './scan-filters'

export function FilterDrawer({ value, change, sectors, children, count }: {
  value: Filters; change: (next: Filters) => void; sectors: string[]; children?: React.ReactNode; count?: number
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [mobile, setMobile] = useState(false)
  return <>
    <button ref={trigger} className="filter-trigger" type="button" aria-label="Filters" title="Filters" aria-haspopup="dialog" onClick={() => {
      setMobile(matchMedia('(max-width: 767px)').matches)
      setOpen(true)
    }}>
      <UiIcon name="filters" /><span>{count === undefined ? 'Filters' : 'Filters · ' + count}</span>
    </button>
    <MotionSheet label="Filters" open={open} mobile={mobile} dismiss={() => setOpen(false)} onClosed={() => trigger.current?.focus()}>
      <ScanFilters value={value} change={change} sectors={sectors}>{children}</ScanFilters>
    </MotionSheet>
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
