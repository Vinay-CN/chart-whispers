'use client'

import type { CSSProperties } from 'react'
import { span as MotionMarker } from 'motion/react-m'
import { boundsAt } from '../lib/core'
import type { SavedLevel } from '../lib/workspace/model'
import { formatPrice } from './market-format'
import { useNoMotion } from './ui-motion'

const compact = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 })

export function levelPrice(level: SavedLevel, at: number) {
  const bounds = at || level.kind !== 'trendline' ? boundsAt(level, at) : null
  if (!bounds) return 'Projection unavailable'
  return bounds.low === bounds.high ? formatPrice(bounds.low) : '₹' + compact.format(bounds.low) + '–' + compact.format(bounds.high)
}

export function LevelLadder({ levels, at, price }: { levels: readonly SavedLevel[]; at: number; price?: number }) {
  const reduced = useNoMotion()
  const entries = levels.flatMap(level => {
    if (!at && level.kind === 'trendline') return []
    const bounds = boundsAt(level, at)
    if (!bounds) return []
    return [{ level, role: bounds.role, center: bounds.low + (bounds.high - bounds.low) / 2 }]
  }).sort((a, b) => a.center - b.center || a.level.id.localeCompare(b.level.id))
  if (!entries.length) return null
  const markers = entries.length <= 4 ? entries : entries.filter(({ level }) => ['S2', 'S1', 'R1', 'R2'].includes(level.label)).slice(0, 4)
  const ladder = markers.length ? markers : entries.slice(0, 4)
  const extras = entries.filter(entry => !ladder.includes(entry))
  const tickPosition = (index: number) => (index + .5) * 100 / ladder.length
  function pricePosition(value: number) {
    if (value < ladder[0].center) return 0
    const next = ladder.findIndex(entry => entry.center >= value)
    if (next < 0) return 100
    if (next === 0) return tickPosition(0)
    const left = ladder[next - 1].center
    const fraction = (value - left) / (ladder[next].center - left)
    return tickPosition(next - 1) + fraction * (tickPosition(next) - tickPosition(next - 1))
  }
  const position = price === undefined ? undefined : pricePosition(price) + '%'
  return <div className="level-ladder level-chips" data-testid="level-ladder">
    <div className="ladder-track" aria-hidden="true">
      {ladder.map(({ level, role }, index) => <i className={'ladder-tick tone-' + role} key={level.id} style={{ left: tickPosition(index) + '%' }} />)}
      {position && (reduced ? <b className="ladder-current" style={{ left: position }} /> :
        <MotionMarker className="ladder-marker" initial={false} animate={{ x: position }}
          transition={{ type: 'spring', duration: .22, bounce: 0 }}>
          <b className="ladder-current" />
        </MotionMarker>)}
    </div>
    <div className="ladder-values" style={{ '--ladder-size': ladder.length } as CSSProperties}>
      {[...ladder, ...extras].map(({ level, role }) => <span className={'tone-' + role} key={level.id} title={level.label + ' ' + levelPrice(level, at)}>
        <strong>{level.label}</strong>{' '}{levelPrice(level, at)}
      </span>)}
    </div>
    {price !== undefined && <span className="sr-only">Current price {formatPrice(price)}</span>}
  </div>
}
