import { boundsAt, beyond, distance, inZone, type Level } from './levels'
import { acceptQuote, latestClose, marketOpen, minute, positive, sessionDate,
  type AcceptedQuote, type Calendar, type Candle, type Quote } from './session'

type Kind = 'approaching' | 'touched' | 'broken'
type Outcome = 'respected' | 'broken'
export type State = {
  revision: number
  phase: 'idle' | Kind
  since: number
  lastQuote: AcceptedQuote | null
  lastCandleCloseAt: number
  breakArmed: boolean
  openTouchAt: number | null
  lastSent: Partial<Record<Kind, number>>
}
export type Tick = { now: number; quote?: Quote | null; candles?: readonly Candle[] }
type Settings = { approachPct: number; cooldownMin: number }
type Decision = {
  state: State
  event: { kind: Kind; price: number; at: number; session: string } | null
  outcome: Outcome | null
}

export function initialState(level: Level, since: number): State {
  return { revision: level.revision, since, phase: 'idle', lastQuote: null, lastCandleCloseAt: since,
    breakArmed: true, openTouchAt: null, lastSent: {} }
}

const material = ['low', 'high', 't1', 'p1', 't2', 'p2', 'kind', 'timeframe', 'trend_role'] as const

export function revise(previous: Level, edit: Level, state: State, at: number) {
  const changed = material.some(key => (previous[key] ?? null) !== (edit[key] ?? null))
  const level = { ...edit, revision: previous.revision + Number(changed) }
  const reset = changed || previous.active !== edit.active
  return { level, state: reset ? { ...initialState(level, at), lastSent: state.lastSent } : state }
}

function crossed(level: Level, previous: AcceptedQuote | null, current: AcceptedQuote, edge: number) {
  if (!previous) return false
  // A checkpoint only stores a quote after its projection has validated.
  const priorEdge = boundsAt(level, previous.at)!.low
  return Math.sign(previous.price - priorEdge) * Math.sign(current.price - edge) < 0
}

export function evaluate(level: Level, previous: State, tick: Tick, settings: Settings, calendar?: Calendar): Decision {
  const { approachPct, cooldownMin } = settings
  const { now } = tick
  if (!positive(approachPct) || !Number.isInteger(cooldownMin) || cooldownMin < 0) throw new RangeError('Invalid alert settings')
  if (previous.revision !== level.revision) throw new Error('Stale checkpoint revision')
  const state = { ...previous }
  const decision: Decision = { state, event: null, outcome: null }
  if (!level.active || !marketOpen(now, calendar)) return decision

  function advance(kind: Kind, price: number, at: number) {
    state.phase = kind
    if (kind === 'broken') {
      decision.outcome = 'broken'
      state.openTouchAt = null
    } else if (kind === 'touched') {
      state.openTouchAt ??= at
    }
    const last = state.lastSent[kind]
    if (last === undefined || now - last >= cooldownMin * minute) {
      state.lastSent = { ...state.lastSent, [kind]: now }
      decision.event = { kind, price, at, session: sessionDate(at) }
    }
    return decision
  }

  const prior = previous.lastQuote
  if (prior && sessionDate(prior.at) !== sessionDate(now)) state.lastQuote = null
  const crossingStart = state.lastQuote
  const q = acceptQuote(tick.quote ?? null, now, crossingStart?.at, calendar)
  const b = q && q.at >= state.since ? boundsAt(level, q.at) : null
  if (b) state.lastQuote = q

  // The break latch survives distance resets. Only a completed close can re-arm it.
  const bar = latestClose(tick.candles ?? [], level.timeframe, now, calendar)
  if (bar && bar.closeAt > state.lastCandleCloseAt) {
    const edge = boundsAt(level, bar.closeAt)
    if (edge) {
      state.lastCandleCloseAt = bar.closeAt
      const broken = beyond(bar.close, edge)
      state.breakArmed = !broken
      if (broken && previous.breakArmed) return advance('broken', bar.close, bar.closeAt)
    }
  }

  if (!q || !b) return decision
  const gap = distance(q.price, b)!
  const canTouch = state.phase === 'idle' || state.phase === 'approaching'
  if (canTouch && (inZone(q.price, b) || (b.low === b.high && crossed(level, crossingStart, q, b.low)))) {
    return advance('touched', q.price, q.at)
  }
  if (state.phase === 'idle' && gap <= approachPct) return advance('approaching', q.price, q.at)

  if (state.openTouchAt !== null && gap >= 2 * approachPct && !beyond(q.price, b)) {
    decision.outcome = 'respected'
    state.openTouchAt = null
  }
  if (gap > 2 * approachPct) state.phase = 'idle'
  return decision
}

export function hitRate(outcomes: readonly { symbol: string; result: Outcome }[], symbol?: string) {
  const resolved = outcomes.filter(row => symbol === undefined || row.symbol === symbol)
  return resolved.length ? resolved.filter(row => row.result === 'respected').length / resolved.length : null
}
