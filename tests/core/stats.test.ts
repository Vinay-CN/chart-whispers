import { describe, expect, it } from 'vitest'
import { aggregateStats, recentSessionRange, staleLevel } from '../../lib/core/stats'
import type { Level } from '../../lib/core'

const at = (date: string) => Date.parse(date + 'T15:30:00+05:30')
const row = { symbol: 'RELIANCE', label: 'S1', kind: 'support' as const, timeframe: '1d' as const, sector: 'Energy' }
const level: Level = { id: '1', active: true, revision: 1, kind: 'support', low: 90, high: 90, timeframe: '1D' }

describe('level statistics', () => {
  it('counts sessions in Kolkata, skips holidays, and keeps all denominators consistent', () => {
    const now = at('2026-12-21')
    const calendar = { holidays: ['2026-12-18'] }
    const range = recentSessionRange(now, 2, calendar)
    expect(range).toEqual({ from: Date.parse('2026-12-17T00:00:00+05:30'), to: now })
    const result = aggregateStats([
      { ...row, at: at('2026-12-17'), result: 'respected' },
      { ...row, at: now, result: 'unresolved' },
      { ...row, at: now, result: 'broken', label: 'R2', kind: 'resistance', timeframe: '15m' },
      { ...row, at: at('2026-12-18'), result: 'broken' },
      { ...row, at: at('2026-12-16'), result: 'broken' },
      { ...row, at: now + 1, result: 'broken' },
    ], range, calendar)
    expect(result.overall).toEqual({ respected: 1, broken: 1, total: 2, rate: .5 })
    expect(result.by.symbol[0]).toMatchObject({ key: 'RELIANCE', rate: .5 })
    expect(result.by.sector[0]).toMatchObject({ key: 'Energy', total: 2 })
    expect(result.by.label).toEqual(expect.arrayContaining([expect.objectContaining({ key: 'R2', rate: 0 })]))
    expect(result.by.kind).toEqual(expect.arrayContaining([expect.objectContaining({ key: 'support', rate: 1 })]))
    expect(result.by.timeframe).toEqual(expect.arrayContaining([expect.objectContaining({ key: '1D', rate: 1 })]))
  })

  it('shows an empty rate and starts before today if the market has not opened', () => {
    const range = recentSessionRange(Date.parse('2026-12-21T08:00:00+05:30'), 1)
    expect(range.from).toBe(Date.parse('2026-12-18T00:00:00+05:30'))
    expect(aggregateStats([{ ...row, at: at('2026-12-18'), result: 'unresolved' }], range).overall.rate).toBeNull()
  })

  it('uses inclusive review age and strict nearest-edge distance for active levels', () => {
    const now = at('2026-12-21')
    const reviewed = new Date(at('2026-12-07')).toISOString()
    expect(staleLevel(level, reviewed, now, { price: 100, at: now })).toEqual({ reviewDue: true, far: false, distance: 10 })
    expect(staleLevel(level, null, now, null)).toMatchObject({ reviewDue: true, far: false })
    expect(staleLevel({ ...level, active: false }, null, now, null)).toBeNull()
    expect(staleLevel({ ...level, low: 80 }, new Date(now).toISOString(), now, { price: 101, at: now }))
      .toMatchObject({ reviewDue: false, far: true })
  })
})

it('defers an interval ending on Saturday through Monday’s holiday and a custom Tuesday open', () => {
  const calendar = { holidays: ['2026-12-21'], open: '10:00' }
  const reviewed = new Date(at('2026-12-18')).toISOString()
  const open = Date.parse('2026-12-22T10:00:00+05:30')
  expect(staleLevel(level, reviewed, open - 1, null, 1, calendar)).toBeNull()
  expect(staleLevel(level, reviewed, open, null, 1, calendar)?.reviewDue).toBe(true)
  expect(staleLevel(level, reviewed, open, null, 6, calendar)).toBeNull()
  expect(staleLevel(level, reviewed, open, null, 0, calendar)).toBeNull()
  expect(staleLevel(level, reviewed, open, null, 1.5, calendar)).toBeNull()
  expect(staleLevel(level, reviewed, at('2026-12-26'), null, 1, calendar)?.reviewDue).toBe(true)
})
