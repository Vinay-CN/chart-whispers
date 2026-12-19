import { expect, it } from 'vitest'
import { boardDefaults, layoutFor, layoutKey, readFilters, referenceLines } from '../lib/workspace/board'
import { time } from './core/fixtures'

it('applies presets and restores saved chart coordinates by symbol', () => {
  const symbols = ['BANKNIFTY', 'NIFTY']
  const layout = layoutFor(symbols, '2x2')
  expect(layout.map(x => [x.i, x.x, x.w])).toEqual([['BANKNIFTY', 0, 6], ['NIFTY', 6, 6]])
  expect(layoutFor(['NIFTY', 'BANKNIFTY'], '2x2', layout)[0]).toMatchObject({ x: 6, i: 'NIFTY' })
  expect(layoutFor(symbols, '3x3').map(item => item.w)).toEqual([4, 4])
  expect(layoutFor(symbols, '4x4').map(item => item.w)).toEqual([3, 3])
  expect(layoutKey('free', ['A', 'B'], null)).toBe(layoutKey('free', ['B', 'A'], null))
  expect(layoutKey('free', ['A', 'B'], 'Index')).not.toBe(layoutKey('free', ['A', 'B'], null))
  expect(layoutFor(symbols, '2x2', [{ ...layout[0], w: 20 }, layout[1]])).toEqual(layout)
})

it('normalizes filters from saved board rows', () => {
  expect(readFilters(null)).toEqual(boardDefaults)
  expect(readFilters({ mode: 'atr', max: 50, preset: '4x4', timeframe: '1W', status: 'near_support', sectors: ['Index', 0] }))
    .toMatchObject({ mode: 'atr', max: 20, preset: '4x4', timeframe: '1W', status: 'near_support', sectors: ['Index'] })
})

it('derives dashed reference groups from the previous session and available OI', () => {
  const now = time('2026-12-17')
  const closeAt = time('2026-12-16', '15:30')
  const daily = [{ openAt: time('2026-12-16', '09:15'), closeAt, timeframe: '1D' as const, complete: true,
    open: 100, high: 110, low: 90, close: 100, volume: 10 }]
  const oi = { status: 'ok' as const, expiry: '2026-12-29', capturedAt: now, call: 105, put: null }
  expect(referenceLines(daily, now, boardDefaults.overlays, oi)).toEqual([
    { label: 'PDH', price: 110, kind: 'day', role: 'resistance' }, { label: 'PDL', price: 90, kind: 'day', role: 'support' },
  ])
  const lines = referenceLines(daily, now, { previousDay: false, pivots: true, oi: true }, oi)
  expect(lines).toContainEqual({ label: 'Pivot', price: 100, kind: 'pivot' })
  expect(lines).toContainEqual({ label: 'CPR low', price: 100, kind: 'pivot' })
  expect(lines).toContainEqual({ label: 'Call OI', price: 105, kind: 'oi', role: 'resistance' })
  expect(lines).toHaveLength(12)
  const earlier = [
    { ...daily[0], closeAt: time('2026-12-10', '15:30'), high: 114 },
    { ...daily[0], closeAt: time('2026-11-17', '15:30'), low: 86 },
  ]
  expect(referenceLines([...daily, ...earlier], now, { ...boardDefaults.overlays, periods: true })).toEqual(
    expect.arrayContaining([
      { label: 'Weekly high', price: 114, kind: 'period', role: 'resistance' },
      { label: 'Monthly low', price: 86, kind: 'period', role: 'support' },
    ]),
  )
})

it('removes stale or future-dated OI levels from charts and adoption options', () => {
  const now = time('2026-12-17')
  for (const capturedAt of [now - 180_000, now + 1]) {
    const oi = { status: 'ok' as const, expiry: '2026-12-29', capturedAt, call: 105, put: 98 }
    expect(referenceLines([], now, { ...boardDefaults.overlays, oi: true }, oi)).toEqual([])
  }
})
