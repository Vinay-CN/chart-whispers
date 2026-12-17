import { describe, expect, it } from 'vitest'
import { evaluate, initialState, revise, hitRate, type Level, type State, type Tick } from '../../lib/core'
import { bar, level, line, min, now, quote, resistance, time } from './fixtures'

const settings = { approachPct: 1, cooldownMin: 30 }
const start = initialState(level, now - 10 * min)
function tick(state: State, price: number | null, minutes = 0, target: Level = level, changes: Partial<Tick> = {}) {
  const at = now + minutes * min
  return evaluate(target, state, { now: at, quote: price === null ? null : quote(price, at), ...changes }, settings)
}

describe('A1–A4 observations and episodes', () => {
  it('approaches from either side, skips bands and does not repeat on oscillation or cooldown expiry', () => {
    const a = tick(start, 99.5)
    expect(a.event).toMatchObject({ kind: 'approaching', price: 99.5 })
    const b = tick(a.state, 98.5, 1)
    expect(b.state.phase).toBe('approaching')
    expect(tick(b.state, 99.9, 31).event).toBeNull()
    const cross = tick(b.state, 105, 2)
    expect(cross.event?.kind).toBe('touched')
    expect(cross.outcome).toBeNull()
    const first = tick(start, 100)
    expect(first.event?.kind).toBe('touched')
    expect(tick(first.state, 100.1, 31).event).toBeNull()
    expect(tick(first.state, 99.9, 32).event).toBeNull()
    expect(tick(start, 105).state.phase).toBe('idle')
    expect(tick(tick(start, 105).state, 95, 1).event?.kind).toBe('touched')
  })
  it('distinguishes zone entry from jumping over both edges and handles moving crossings', () => {
    const zone = { ...level, high: 103 }
    const before = tick(start, 110, 0, zone)
    expect(tick(before.state, 95, 1, zone).event).toBeNull()
    expect(tick(before.state, 103, 1, zone).event?.kind).toBe('touched')
    expect(tick(before.state, 100, 1, zone).event?.kind).toBe('touched')
    const moving = tick(start, 101, 0, line)
    expect(tick(moving.state, 101, 2, line).event?.kind).toBe('touched')
    const invalid = { ...line, p2: 0 }
    expect(tick(start, 101, 0, invalid).state).toEqual(start)
    expect(tick(start, null, 0, invalid, { candles: [bar(90)] }).state).toEqual(start)
  })
  it('resolves once at exact retreat equality but resets only beyond it', () => {
    const s = { ...level, low: 98, high: 98 }
    const touch = tick(start, 98, 0, s)
    const equal = tick(touch.state, 100, 1, s)
    expect(equal.outcome).toBe('respected')
    expect(equal.state.phase).toBe('touched')
    const reset = tick(equal.state, 101, 2, s)
    expect(reset.outcome).toBeNull()
    expect(reset.state.phase).toBe('idle')
    const r = { ...resistance, low: 102, high: 102 }
    expect(tick(tick(start, 102, 0, r).state, 100, 1, r).outcome).toBe('respected')
    expect(tick(tick(start, 100).state, 95, 1).outcome).toBeNull()
    const falling = { ...line, trend_role: 'resistance' as const }
    expect(tick(tick(start, 100, 0, falling).state, 99, 2, falling).outcome).toBe('respected')
  })
  it('suppresses only the same kind strictly inside cooldown, retaining the transition', () => {
    const a = tick(start, 100.5)
    const touched = tick(a.state, 100, 1)
    expect(touched.event?.kind).toBe('touched')
    const idle = tick(touched.state, 104, 2).state
    const suppressed = tick(idle, 100, 30)
    expect(suppressed.event).toBeNull()
    expect(suppressed.state.phase).toBe('touched')
    expect(suppressed.state.lastSent).toEqual(idle.lastSent)
    expect(tick(suppressed.state, 100, 31).event).toBeNull()
    expect(tick(idle, 100, 31).event?.kind).toBe('touched')
    expect(evaluate(level, idle, { now: now + 3 * min, quote: quote(100, now + 3 * min) },
      { ...settings, cooldownMin: 0 }).event?.kind).toBe('touched')
  })
  it('breaks outrank touch and retreat, consume one latest close, and need a re-arming close', () => {
    const first = tick(start, 100, 0, level, { candles: [bar(99), bar(101, now - min)] })
    expect(first.event).toMatchObject({ kind: 'broken', price: 99, session: '2026-12-17' })
    expect(first.outcome).toBe('broken')
    expect(first.state.openTouchAt).toBeNull()
    const reset = tick(first.state, 94, 1, level, { candles: [bar(99)] })
    expect(reset.state.phase).toBe('idle')
    expect(reset.outcome).toBeNull()
    const beyond = tick(reset.state, null, 31, level, { candles: [bar(95, now + 30 * min)] })
    expect(beyond.event).toBeNull()
    expect(beyond.outcome).toBeNull()
    const armed = tick(beyond.state, null, 32, level, { candles: [bar(100, now + 32 * min)] })
    expect(tick(armed.state, null, 33, level, { candles: [bar(99, now + 33 * min)] }).event?.kind).toBe('broken')
    const touch = tick(start, 100)
    expect(tick(touch.state, 110, 1, level, { candles: [bar(90, now + min)] }).outcome).toBe('broken')
    expect(tick(start, null, 1, { ...line, trend_role: 'resistance' }, { candles: [bar(100.5)] }).outcome).toBe('broken')
  })
  it('counts only resolved outcomes overall and per symbol', () => {
    const outcomes = [{ symbol: 'A', result: 'respected' }, { symbol: 'B', result: 'broken' }] as const
    expect(hitRate(outcomes)).toBe(0.5)
    expect(hitRate(outcomes, 'B')).toBe(0)
    expect(hitRate(outcomes, 'A')).toBe(1)
    expect(hitRate(outcomes, 'C')).toBeNull()
    expect(hitRate([])).toBeNull()
  })
})

describe('session and checkpoint boundaries', () => {
  it('C1/C2 defers late daily candles to the next eligible tick, preserving the close date', () => {
    const close = time(undefined, '15:30')
    const open = time('2026-12-18', '09:15')
    const daily = { ...level, timeframe: '1D' as const }
    const final = bar(99, close, { timeframe: '1D' })
    const run = (at: number, state = start, complete = true) =>
      evaluate(daily, state, { now: at, candles: [{ ...final, complete }] }, settings)
    expect(run(close, start, false).state).toEqual(start)
    expect(run(close).event?.kind).toBe('broken')
    expect(run(close + 1).state).toEqual(start)
    const late = run(open)
    expect(late.event).toMatchObject({ session: '2026-12-17', kind: 'broken', at: close })
    expect(late.state.lastSent.broken).toBe(open)
    expect(run(open + min, late.state).event).toBeNull()
    expect(run(open, initialState(daily, close)).event).toBeNull()
  })
  it('discards crossing history at a session gap, keeps reservations and respects holidays', () => {
    const before = tick(start, 100.5).state
    const tomorrow = time('2026-12-18')
    expect(evaluate(level, before, { now: tomorrow }, settings).state.lastQuote).toBeNull()
    const after = evaluate(level, before, { now: tomorrow, quote: quote(94, tomorrow) }, settings)
    expect(after.event).toBeNull()
    expect(after.state.lastSent).toEqual(before.lastSent)
    expect(evaluate(level, start, { now, quote: quote(100) }, settings, { holidays: ['2026-12-17'] }).state).toEqual(start)
  })
  it('D1 handles stale data independently and records quote provenance', () => {
    const q = { ...quote(100), exchangeAt: now - min }
    const a = tick(start, null, 0, level, { quote: q })
    expect(a.state.lastQuote).toEqual({ at: now - min, source: 'exchange', price: 100 })
    expect(tick(a.state, 0, 1).state).toEqual(a.state)
    const b = tick(a.state, null, 1, level, { quote: q, candles: [bar(98)] })
    expect(b.outcome).toBe('broken')
    expect(b.state.lastQuote).toEqual(a.state.lastQuote)
    expect(tick(start, 100, 0, level, { candles: [bar(NaN)] }).state.lastQuote?.source).toBe('fetch')
  })
  it('D2 increments once on material edits, dropping observation history but retaining cooldown', () => {
    const touch = tick(start, 100).state
    const cosmetic = { ...level, label: 'new' }
    expect(revise(level, cosmetic, touch, now)).toEqual({ level: cosmetic, state: touch })
    for (const edit of [{ low: 95, high: 96 }, { kind: 'resistance' as const }, { timeframe: '1h' as const }]) {
      const changed = revise(level, { ...level, ...edit }, touch, now + min)
      expect(changed.level.revision).toBe(2)
      expect(changed.state).toEqual({ ...initialState(changed.level, now + min), lastSent: touch.lastSent })
      expect(tick(changed.state, null, 2, changed.level, { candles: [bar(80)] }).outcome).toBeNull()
    }
    expect(revise(line, { ...line, p1: 150 }, start, now).level.revision).toBe(2)
    expect(revise(line, { ...line, trend_role: 'resistance' }, start, now).level.revision).toBe(2)
    const off = revise(level, { ...level, active: false }, touch, now)
    expect(tick(off.state, 100, 1, off.level).state).toEqual(off.state)
    const on = revise(off.level, level, off.state, now + min)
    expect(on.level.revision).toBe(1)
    expect(on.state.openTouchAt).toBeNull()
    expect(tick(on.state, 100, 2).event).toBeNull()
    expect(tick(on.state, 100, 1, level, { quote: quote(100, now) }).state).toEqual(on.state)
    expect(() => tick(touch, 100, 1, { ...level, revision: 2 })).toThrow(/revision/i)
  })
  it('D3 rejects invalid settings', () => {
    for (const approachPct of [0, -1, Infinity, NaN])
      expect(() => evaluate(level, start, { now }, { ...settings, approachPct })).toThrow()
    for (const cooldownMin of [-1, 0.5, NaN])
      expect(() => evaluate(level, start, { now }, { ...settings, cooldownMin })).toThrow()
  })
})
