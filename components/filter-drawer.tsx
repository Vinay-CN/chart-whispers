'use client'

import { useId, useLayoutEffect, useRef, useState } from 'react'
import { AnimatePresence } from 'motion/react-sync'
import { div as MotionDiv } from 'motion/react-m'
import { statuses, type ScanFilters as Filters } from '../lib/workspace/scan'
import { UiIcon } from './ui-icon'
import { ScanFilters } from './scan-filters'
import { easeOut, useNoMotion } from './ui-motion'

export function FilterDrawer({ value, change, sectors, children, count }: {
  value: Filters; change: (next: Filters) => void; sectors: string[]; children?: React.ReactNode; count?: number
}) {
  const drawer = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const title = useId()
  const reduced = useNoMotion()
  const [open, setOpen] = useState(false)
  const [mobile, setMobile] = useState(false)
  useLayoutEffect(() => {
    if (open && !drawer.current?.open) drawer.current?.showModal()
  }, [open])
  const offset = mobile ? { y: 24 } : { x: 24 }
  const transition = { duration: reduced ? 0 : .22, ease: easeOut }
  function close() {
    setOpen(false)
    if (reduced) drawer.current?.close()
  }
  return <>
    <button ref={trigger} className="filter-trigger" type="button" aria-label="Filters" title="Filters" aria-haspopup="dialog" onClick={() => {
      setMobile(matchMedia('(max-width: 767px)').matches)
      setOpen(true)
    }}>
      <UiIcon name="filters" /><span>{count === undefined ? 'Filters' : 'Filters · ' + count}</span>
    </button>
    <dialog className="filter-drawer filter-dialog" ref={drawer} aria-labelledby={title}
      onCancel={event => { event.preventDefault(); close() }} onClose={() => trigger.current?.focus()}>
      <AnimatePresence initial={false} onExitComplete={() => drawer.current?.close()}>
        {open && <MotionDiv key="backdrop" className="filter-backdrop" aria-hidden="true" onClick={close}
          initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition} />}
        {open && <MotionDiv key="panel" className="drawer-panel"
          initial={reduced ? false : { ...offset, opacity: 0 }} animate={{ x: 0, y: 0, opacity: 1 }}
          exit={{ ...offset, opacity: 0 }} transition={transition}>
          <div className="drawer-body stack">
            <div className="page-head"><h2 id={title}>Filters</h2><button className="primary" type="button" onClick={close}>Done</button></div>
            <ScanFilters value={value} change={change} sectors={sectors}>{children}</ScanFilters>
          </div>
        </MotionDiv>}
      </AnimatePresence>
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
