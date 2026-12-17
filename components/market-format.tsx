const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
const expiry = new Intl.DateTimeFormat('en-IN', { month: 'short', day: 'numeric', timeZone: 'UTC' })
export const formatPrice = (price?: number) => price === undefined ? 'Unavailable' : money.format(price)
export const formatDistance = (distance: number, mode: 'percent' | 'atr') =>
  Number.isFinite(distance) ? distance.toFixed(2) + (mode === 'percent' ? '%' : ' ATR') : '—'

export function ExpiryBadge({ date }: { date?: string }) {
  return date ? <time className="chip" dateTime={date}>{expiry.format(new Date(date))}</time> : '—'
}
