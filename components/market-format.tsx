const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })
const number = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const formatNumber = (price: number) => number.format(price)
export const formatChange = (change: number) => (change > 0 ? '+' : '') + change.toFixed(2) + '%'
export const marketTone = (change?: number) => change === undefined || change === 0 ? 'flat' : change > 0 ? 'up' : 'down'
const expiry = new Intl.DateTimeFormat('en-IN', { month: 'short', day: 'numeric', timeZone: 'UTC' })
export const formatPrice = (price?: number) => price === undefined ? 'Unavailable' : money.format(price)
export const formatDistance = (distance: number, mode: 'percent' | 'atr') =>
  Number.isFinite(distance) ? distance.toFixed(2) + (mode === 'percent' ? '%' : ' ATR') : '—'

export function ExpiryBadge({ date }: { date?: string }) {
  return date ? <time className="chip" dateTime={date}>{expiry.format(new Date(date))}</time> : '—'
}

export function statusTone(status: string) {
  switch (status) {
    case 'Broke out': return 'up'
    case 'Broke down': return 'down'
    case 'In zone': return 'zone'
    case 'Approaching': return 'approaching'
    default: return 'neutral'
  }
}
