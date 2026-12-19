'use client'

import { createContext, useContext, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { AnimatePresence, LazyMotion, domLayout, useIsPresent } from 'motion/react-sync'
import { i as MotionIndicator, span as MotionSpan } from 'motion/react-m'
import { animate } from 'motion/mini'

const query = '(prefers-reduced-motion: reduce)'
const reducedSnapshot = () => matchMedia(query).matches
function subscribe(listener: () => void) {
  const media = matchMedia(query)
  media.addEventListener('change', listener)
  return () => media.removeEventListener('change', listener)
}
// Server markup and the first hydration pass are static until the browser preference is known.
const ReducedMotion = createContext(true)
export const useNoMotion = () => useContext(ReducedMotion)
export const easeOut = [0.22, 1, 0.36, 1] as const
export const positionTransition = { duration: .2, ease: easeOut }
export const fadeTransition = { duration: .15, ease: 'easeOut' } as const

export function WorkspaceMotion({ children }: { children: ReactNode }) {
  const reduced = useSyncExternalStore(subscribe, reducedSnapshot, () => true)
  return <ReducedMotion.Provider value={reduced}>
    <LazyMotion features={domLayout} strict>{children}</LazyMotion>
  </ReducedMotion.Provider>
}

export function TabUnderline({ group }: { group: string }) {
  const reduced = useNoMotion()
  if (reduced) return <i aria-hidden="true" className="tab-underline" />
  return <MotionIndicator aria-hidden="true" className="tab-underline" layoutId={group} initial={false}
    transition={{ layout: positionTransition }} />
}

export function FlashPrice({ price, live, children, testId }: {
  price?: number; live: boolean; children: ReactNode; testId?: string
}) {
  const reduced = useNoMotion()
  const element = useRef<HTMLElement>(null)
  const previous = useRef<number | undefined>(undefined)
  useLayoutEffect(() => {
    const before = previous.current
    previous.current = live ? price : undefined
    const node = element.current
    if (!node || reduced || !live || price === undefined || before === undefined || price === before) return
    const color = price > before ? 'var(--up-ink)' : 'var(--down-ink)'
    const flash = animate(node, { color: [color, 'var(--ink)'] }, { duration: .3, ease: 'easeOut' })
    return () => { flash.cancel(); node.style.removeProperty('color') }
  }, [price, live, reduced])
  return <strong ref={element} data-testid={testId}>{children}</strong>
}

function Signal({ children }: { children: ReactNode }) {
  const present = useIsPresent()
  return <MotionSpan className="status-layer" aria-hidden={!present || undefined} initial={{ opacity: 0 }}
    animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fadeTransition}>{children}</MotionSpan>
}

export function StatusFade({ status, children }: { status: string; children: ReactNode }) {
  const reduced = useNoMotion()
  return <span className="status-fade">{reduced ? <span className="status-layer">{children}</span> :
    <AnimatePresence initial={false}><Signal key={status}>{children}</Signal></AnimatePresence>}
  </span>
}
