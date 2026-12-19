import { boundsAt, distance, positive, type Level } from '../core'

export type PriceRange = { minValue: number; maxValue: number }

export function fitPriceRange(candles: PriceRange | null, levels: readonly Level[],
  times: readonly number[], extraPrices: readonly number[] = []): PriceRange | null {
  let low = candles?.minValue ?? Infinity
  let high = candles?.maxValue ?? -Infinity
  let hasOverlay = false
  function include(price: number) {
    if (!positive(price)) return
    low = Math.min(low, price)
    high = Math.max(high, price)
    hasOverlay = true
  }
  for (const level of levels) {
    if (!level.active) continue
    for (const at of level.kind === 'trendline' ? times : times.slice(-1)) {
      const bounds = boundsAt(level, at)
      if (bounds) { include(bounds.low); include(bounds.high) }
    }
  }
  for (const price of extraPrices) include(price)
  if (!hasOverlay) return candles
  const padding = (high - low || high) * .03
  // Keep the arithmetic range positive even for levels far below the candles.
  return { minValue: Math.max(low / 2, low - padding), maxValue: high + padding }
}

export function levelViews<T extends Level>(levels: readonly T[], at: number, price?: number) {
  const views = levels.flatMap(level => {
    const bounds = level.active ? boundsAt(level, at) : null
    return bounds ? [{ ...bounds, id: level.id, level, gap: price === undefined ? null : distance(price, bounds) }] : []
  })
  let nearest: typeof views[number] | undefined
  for (const current of views) {
    if (current.gap === null) continue
    if (!nearest || current.gap < nearest.gap! || (current.gap === nearest.gap && current.id < nearest.id)) nearest = current
  }
  return { views, nearest }
}

export function offscreenSide(bounds: { low: number; high: number }, visible: PriceRange) {
  if (bounds.low > visible.maxValue) return 'top'
  if (bounds.high < visible.minValue) return 'bottom'
  return null
}
