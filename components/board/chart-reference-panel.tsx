'use client'

import { freshOi, type referenceSnapshot } from '../../lib/core'
import type { ChartOverlays, OiResult, ReferenceLine } from '../../lib/workspace/board'
import { ExpiryBadge, formatPrice } from '../market-format'

const groups = [
  ['previousDay', 'day', 'Previous day'], ['periods', 'period', 'Weekly and monthly'],
  ['pivots', 'pivot', 'Classic pivots and CPR'], ['oi', 'oi', 'Option open interest'],
] as const

const clock = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })
export const referenceTime = (at: number) => clock.format(at) + ' IST'

export function ChartReferencePanel({ lines, overlays, setOverlays, hidden, toggle, now, sourceTimes, oi, oiError, adopt, busy }: {
  lines: ReferenceLine[]
  overlays: ChartOverlays
  setOverlays: (value: ChartOverlays) => void
  hidden: string[]
  toggle: (label: string) => void
  now: number
  sourceTimes: ReturnType<typeof referenceSnapshot>['source']
  oi?: OiResult
  oiError: boolean
  adopt: (line: ReferenceLine) => void
  busy: boolean
}) {
  return <div className="chart-reference-panel">
    <small>{sourceTimes.timeframe} candles · {sourceTimes.day ?
      'Previous close ' + referenceTime(sourceTimes.day) : 'Previous session unavailable'}</small>
    {groups.map(([key, kind, title]) => {
      const items = lines.filter(line => line.kind === kind)
      return <fieldset key={key} className="chart-reference-group">
        <legend>{title}</legend>
        <label className="check"><input type="checkbox" checked={!!overlays[key]}
          onChange={event => setOverlays({ ...overlays, [key]: event.target.checked })} />Show {title.toLowerCase()}</label>
        {key === 'periods' && overlays.periods && <>
          <small>Week · {sourceTimes.week ? referenceTime(sourceTimes.week) : 'Unavailable'}</small>
          <small>Month · {sourceTimes.month ? referenceTime(sourceTimes.month) : 'Unavailable'}</small>
        </>}
        {key === 'oi' && overlays.oi && (oi?.status === 'ok' ?
          <small>{freshOi(oi, now) ? Math.floor((now - oi.capturedAt) / 1000) + 's old' : 'Stale snapshot'} ·
            {' '}{referenceTime(oi.capturedAt)} · Expires <ExpiryBadge date={oi.expiry} /></small> :
          <small>{oi?.status === 'not_supported' ? 'Option OI is unavailable from this provider.' :
            oiError || oi ? 'Option OI is unavailable for this expiry.' : 'Loading option OI…'}</small>)}
        {overlays[key] && !items.length && key !== 'oi' && <small>No completed candle history for this period.</small>}
        <ul>{items.map(line => <li className="chart-reference-line" key={line.label}>
          <div className="page-head">
            <label className="check">
              <input type="checkbox" checked={!hidden.includes(line.label)} onChange={() => toggle(line.label)} />
              {line.label}
            </label>
            <strong>{formatPrice(line.price)}</strong>
          </div>
          <button type="button" disabled={busy} onClick={() => adopt(line)} aria-label={'Adopt ' + line.label + ' as my level'}>Adopt as my level</button>
        </li>)}</ul>
      </fieldset>
    })}
  </div>
}
