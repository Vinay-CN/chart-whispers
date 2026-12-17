import { describe, expect, it } from 'vitest'
import { boundsAt, distance, scan, rankStocks, brokeToday, nearSupport, nearResistance, inZone } from '../../lib/core'
import { bar, level, line, min, now, quote, resistance, time } from './fixtures'

const zone = { ...level, low: 98, high: 102 }
describe('G1–G3 geometry and shared scans', () => {
  it('uses each level timeframe ATR and matches approaching from either side', () => {
    const hourly = { ...level, id: 'hour', timeframe: '1h' as const, low: 103, high: 103 }
    const result = scan([level, hourly], quote(101), [], now, 0.5, tf => tf === '1h' ? 5 : 0.5)
    expect(result.nearest?.distance).toBe(2)
    expect(result.approaching).toBe(true)
    expect(result.filters.near_support).toBe(false)
  })
  it('uses the nearest edge, divides by LTP, and treats both edges as inside', () => {
    expect(distance(80, zone)).toBe(22.5)
    expect(distance(120, zone)).toBe(15)
    for (const p of [98, 100, 102]) {
      expect(inZone(p, zone)).toBe(true)
      expect(distance(p, zone)).toBe(0)
      expect(nearSupport(p, { ...zone, role: 'support' }, 5)).toBe(false)
    }
    expect(distance(80, zone, 3)).toBe(6)
    for (const atr of [0, -1, NaN, Infinity, null]) expect(distance(80, zone, atr)).toBeNull()
    for (const p of [0, -1, NaN, Infinity]) expect(distance(p, zone)).toBeNull()
    expect(distance(100, { low: 101, high: 99 })).toBeNull()
    expect(inZone(NaN, zone)).toBe(false)
  })
  it('orders anchors and projects both ways, including a nonpositive projection', () => {
    const ordered = { ...line, t1: now, p1: 100, t2: now + 10 * min, p2: 110 }
    expect(boundsAt(ordered, now + min)).toEqual(boundsAt(line, now + min))
    expect(boundsAt(line, now + 5 * min)).toEqual({ low: 105, high: 105, role: 'support' })
    expect(boundsAt(line, now - min)?.low).toBe(99)
    expect(boundsAt(line, now + 20 * min)?.low).toBe(120)
    expect(boundsAt(line, now - 100 * min)).toBeNull()
    expect(boundsAt({ ...line, p2: 0 }, now)).toBeNull()
    expect(boundsAt({ ...line, t1: now }, now)).toBeNull()
    expect(boundsAt({ ...line, trend_role: null }, now)).toBeNull()
    expect(boundsAt({ ...level, trend_role: 'support' }, now)).toBeNull()
    expect(boundsAt({ ...level, high: 50 }, now)).toBeNull()
  })
  it('uses directional filters and inclusive thresholds', () => {
    const s = boundsAt({ ...level, low: 99, high: 99 }, now)!
    const r = boundsAt({ ...resistance, low: 101, high: 101 }, now)!
    expect(nearSupport(100, s, 1)).toBe(true)
    expect(nearSupport(100, r, 1)).toBe(false)
    expect(nearResistance(100, r, 1)).toBe(true)
    expect(nearResistance(100, s, 1)).toBe(false)
    expect(nearResistance(101, r, 1)).toBe(false)
    expect(nearSupport(100, s, 0.99)).toBe(false)
    expect(nearSupport(100, s, 0.5, 2)).toBe(true)
    expect(nearResistance(100, r, 1, null)).toBe(false)
    expect(() => scan([level], quote(99), [], now, Infinity)).toThrow()
    expect(scan([line], { ...quote(100.5), exchangeAt: now - min }, [], now, 1).filters.near_support).toBe(false)
    expect(scan([line], quote(100.5), [], now, 1).filters.near_support).toBe(true)
  })
  it('ranks raw distances, but matches any active level independently of nearest', () => {
    const other = { ...resistance, id: 'a', low: 102, high: 102 }
    const levels = [level, other, { ...level, id: 'x', low: 101, high: 101, active: false }]
    const result = scan(levels, quote(101), [], now, 1)
    expect(result.nearest?.id).toBe('a')
    expect(result.nearest?.distance).toBeCloseTo(100 / 101)
    expect(result.filters).toMatchObject({ near_support: true, near_resistance: true, in_zone: false })
    expect(scan([level, { ...other, low: 102.0001, high: 102.0001 }], quote(101), [], now, 1).nearest?.id).toBe('b')
    expect(scan([line], quote(100), [], now, 1).filters.in_zone).toBe(true)
    expect(scan([level], quote(102), [], now, 1, 2).nearest?.distance).toBe(1)
    expect(scan([level], quote(102), [], now, 1, null).nearest?.distance).toBeNull()
    expect(scan([{ ...level, active: false }], quote(100), [], now, 1).nearest).toBeNull()
    expect(scan([line], quote(100, now - min - 1), [bar(90)], now, 1)).toMatchObject({
      nearest: null, filters: { broke_down_today: true, in_zone: false },
    })
    const ranked = rankStocks([{ symbol: 'Z', distance: 1 }, { symbol: 'A', distance: 1 }, { symbol: 'Y', distance: 0 }])
    expect(ranked.map(r => r.symbol)).toEqual(['Y', 'A', 'Z'])
  })
  it('uses the last completed close of the timeframe, strict edges and the close-time line', () => {
    const later = now + 5 * min
    const bars = [bar(100, later), bar(101), bar(110, later, { timeframe: '1h' })]
    expect(brokeToday(resistance, bars, now)).toBe('out')
    expect(brokeToday(resistance, bars, later)).toBeNull()
    expect(brokeToday(level, [bar(100)], now)).toBeNull()
    expect(brokeToday(level, [bar(99), bar(120, later, { complete: false })], later)).toBe('down')
    expect(brokeToday(level, [bar(99, time('2026-12-16'))], now)).toBeNull()
    expect(brokeToday({ ...line, trend_role: 'resistance' }, [bar(101)], later)).toBe('out')
    expect(brokeToday({ ...level, timeframe: '1D' }, [bar(90, now, { timeframe: '1D' })], now)).toBeNull()
    const weekly = { ...level, timeframe: '1W' as const }
    const thursday = time(undefined, '15:30')
    const weekBar = bar(90, thursday, { timeframe: '1W' })
    expect(brokeToday(weekly, [weekBar], thursday)).toBeNull()
    expect(brokeToday(weekly, [weekBar], thursday, { holidays: ['2026-12-18'] })).toBe('down')
    expect(scan([resistance], null, [bar(110)], now, 1).filters.broke_out_today).toBe(true)
    expect(scan([{ ...level, high: 90 }], quote(100), [], now, 1).nearest).toBeNull()
  })
})
