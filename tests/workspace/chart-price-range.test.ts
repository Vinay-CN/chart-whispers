import { describe, expect, it } from 'vitest'
import type { Level } from '../../lib/core'
import { fitPriceRange, levelViews, offscreenSide } from '../../lib/workspace/chart-price-range'

const level = (id: string, low: number, high = low): Level => ({
  id, kind: id.startsWith('S') ? 'support' : 'resistance',
  active: true, revision: 1, timeframe: '1D', low, high,
})

describe('chart level fit', () => {
  it('includes all four saved levels and both zone edges far outside the visible candles', () => {
    const levels = [level('S2', 100), level('S1', 250), level('R1', 2_000), level('R2', 4_000, 5_000)]
    const range = fitPriceRange({ minValue: 980, maxValue: 1_020 }, levels, [5, 10, 14], [1_030])
    expect(range!.minValue).toBeGreaterThan(0)
    expect(range!.minValue).toBeLessThan(100)
    expect(range!.maxValue).toBeGreaterThan(5_000)
    expect(range!.maxValue).toBe(5_147)
  })

  it('keeps default candle autoscale when there are no valid active levels or prices', () => {
    const candles = { minValue: 80, maxValue: 110 }
    expect(fitPriceRange(candles, [{ ...level('S2', 20), active: false }, level('R2', Infinity)], [10])).toBe(candles)
    expect(fitPriceRange(null, [], [10])).toBeNull()
  })

  it('includes the projected edges of a trendline across the visible range', () => {
    const trend: Level = { ...level('S1', 200), kind: 'trendline', trend_role: 'support', t1: 0, t2: 10, p1: 100, p2: 200 }
    expect(fitPriceRange({ minValue: 130, maxValue: 150 }, [trend], [0, 10, 20])).toEqual({ minValue: 94, maxValue: 306 })
    expect(fitPriceRange(null, [level('S1', 100)], [10])).toEqual({ minValue: 97, maxValue: 103 })
  })

  it('ranks by raw nearest-edge distance then ID and only marks a fully hidden zone as off-screen', () => {
    const views = levelViews([level('S2', 90), level('R1', 110), level('S1', 98, 101)], 20, 100)
    expect(views.nearest?.id).toBe('S1')
    expect(views.nearest?.gap).toBe(0)
    expect(levelViews([level('S2', 90), level('R1', 110)], 20, 100).nearest?.id).toBe('R1')
    expect(offscreenSide({ low: 95, high: 100 }, { minValue: 99, maxValue: 105 })).toBeNull()
    expect(offscreenSide({ low: 95, high: 98 }, { minValue: 99, maxValue: 105 })).toBe('bottom')
    expect(offscreenSide({ low: 106, high: 112 }, { minValue: 99, maxValue: 105 })).toBe('top')
  })
})
