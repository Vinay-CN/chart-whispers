'use client'

import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { AnimatePresence } from 'motion/react-sync'
import { div as MotionDiv } from 'motion/react-m'
import { easeOut, useNoMotion } from './ui-motion'

/** Keep the native modal focus trap in place until the panel and backdrop have exited. */
export function MotionSheet({ open, mobile, label, title = label, bodyClass = 'drawer-body stack', dismiss, onClosed, children }: {
  open: boolean; mobile: boolean; label: string; title?: string; bodyClass?: string; dismiss: () => void
  onClosed?: () => void; children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const done = useRef<HTMLButtonElement>(null)
  const reduced = useNoMotion()
  useLayoutEffect(() => {
    if (open && !dialog.current?.open) {
      dialog.current?.showModal()
      done.current?.focus({ preventScroll: true })
    }
    if (!open && reduced) dialog.current?.close()
  }, [open, reduced])

  const offset = mobile ? { y: 24 } : { x: 24 }
  const transition = { duration: reduced ? 0 : .22, ease: easeOut }
  const body = <div className={bodyClass}>
    <div className="page-head"><h2>{title}</h2><button ref={done} className="primary" type="button" onClick={dismiss}>Done</button></div>
    {children}
  </div>

  return <dialog className="filter-drawer filter-dialog" ref={dialog} aria-label={label}
    onCancel={event => { event.preventDefault(); dismiss() }} onClose={onClosed}>
    <AnimatePresence initial={false} onExitComplete={() => { if (!open) dialog.current?.close() }}>
      {open && <MotionDiv key="backdrop" className="filter-backdrop" aria-hidden="true" onClick={dismiss}
        initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={transition} />}
      {open && <MotionDiv key="panel" className="drawer-panel"
        initial={reduced ? false : { ...offset, opacity: 0 }} animate={{ x: 0, y: 0, opacity: 1 }}
        exit={{ ...offset, opacity: 0 }} transition={transition}>
        {body}
      </MotionDiv>}
    </AnimatePresence>
  </dialog>
}
