import { freshOi, oiChange } from '../lib/core'
import type { FuturesOi } from '../lib/providers/types'

const clock = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const delta = new Intl.NumberFormat('en-IN', { signDisplay: 'exceptZero' })

export function FuturesChange({ samples, now }: { samples: FuturesOi[string]; now: number }) {
  if (!samples) return <small className="futures-oi">OI unavailable</small>
  const { current, previous } = samples
  const change = oiChange(current, previous, now)
  const label = change !== null ? delta.format(change) : freshOi(current, now) ? 'pending' : 'stale'
  const title = 'Futures open interest · ' + current.expiry + ' expiry · ' +
    (change !== null && previous ? clock.format(previous.capturedAt) + ' to ' : '') + clock.format(current.capturedAt) + ' IST'
  return <small className="futures-oi" title={title} aria-label={title + ' · Change ' + label}>
    ΔOI {label} · <time dateTime={new Date(current.capturedAt).toISOString()}>{clock.format(current.capturedAt)}</time>
  </small>
}
