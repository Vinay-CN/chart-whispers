import { useEffect, useMemo, useState } from 'react'
import { acceptQuote } from '../../lib/core'
import { reviewChanges, reviewPrice, slots, swingLevels, type ReviewChange, type ReviewRow, type Slot } from '../../lib/core/review'
import { toCoreQuote } from '../../lib/providers/types'
import { referenceLines, type Frame } from '../../lib/workspace/board'
import type { SavedLevel } from '../../lib/workspace/model'
import { CandleChart } from '../board/chart'
import { useChartData } from '../board/use-chart-data'
import { formatPrice } from '../market-format'

const overlays = { previousDay: true, pivots: true, oi: true }

export function SpeedReview({ demo, row, frame, busy, exit, next, save }: {
  demo: boolean; row: ReviewRow; frame: Frame; busy: boolean; exit: () => void; next: () => void
  save: (changes: ReviewChange[]) => Promise<boolean>
}) {
  // Freeze this symbol's original revisions until its draft is saved or discarded.
  const [original] = useState(row)
  const { symbol, cells } = original
  const [slot, setSlot] = useState<Slot>(() => slots.find(key => cells[key] !== 'locked') ?? 'S1')
  const [edits, setEdits] = useState<Partial<Record<Slot, string>>>({})
  const [picked, setPicked] = useState('')
  const { market, now, error, oi, oiError } = useChartData(demo, [symbol], frame, overlays, true)
  const bars = market?.candles[symbol + ':' + frame]
  const recent = useMemo(() => bars?.slice(-180), [bars])
  const quote = market?.quotes[symbol]
  const accepted = acceptQuote(quote ? toCoreQuote(quote) : null, now, undefined, market?.calendar)
  const close = market?.isOpen === false ? market.closedPrices?.[symbol] : undefined
  const price = accepted?.price ?? close?.price
  const snapshot = oi[symbol]
  const suggestions = useMemo(() => {
    const refs = referenceLines(market?.candles[symbol + ':1D'] ?? [], now, overlays, snapshot, market?.calendar)
    const swings = swingLevels(bars ?? [], frame, now, market?.calendar)
    const options = refs.map(({ label, price, role, kind }) => ({
      label: kind === 'pivot' && /^[SR]/.test(label) ? 'Pivot ' + label : label, price, role,
    }))
    if (swings.high) options.push({ label: 'Swing high', price: swings.high, role: 'resistance' })
    if (swings.low) options.push({ label: 'Swing low', price: swings.low, role: 'support' })
    return options
  }, [bars, frame, market, now, snapshot, symbol])
  const suggestion = suggestions.find(item => item.label === picked) ??
    suggestions.find(item => item.role === (slot.startsWith('S') ? 'support' : 'resistance')) ?? suggestions[0]
  const changes = useMemo(() => reviewChanges([original], { [symbol]: edits }), [edits, original, symbol])
  const displayed = useMemo(() => changes.map(({ previous, ...edit }): SavedLevel => ({
    id: 'draft-' + edit.label, notes: '', tags: [], revision: 1, active: true, ...previous, ...edit,
  })), [changes])
  const dirty = Object.keys(edits).length > 0
  const locked = cells[slot] === 'locked'

  function choose(value: number) {
    const price = value.toFixed(2)
    if (!busy && !locked && Number(price) > 0) setEdits({ ...edits, [slot]: price })
  }

  function arm(value: Slot) {
    setSlot(value)
    setPicked('')
  }

  async function advance(unchanged: boolean) {
    if (busy) return
    if (unchanged && (dirty || !original.levels.length)) return
    if ((!dirty && !unchanged) || await save(changes)) next()
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented || busy ||
        document.querySelector('dialog[open]') || (event.target instanceof HTMLElement &&
          (event.target.isContentEditable || event.target.closest('input,textarea,select')))) return
      const key = event.key.toLowerCase()
      if (/^[1-4]$/.test(key)) arm(slots[Number(key) - 1])
      else if (key === 'a' && suggestion) choose(suggestion.price)
      else if (key === 'u') void advance(true)
      else if (key === 'enter') void advance(false)
      else if (key === 'escape') setEdits({})
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  })

  return <section className="review-speed stack" aria-label="Speed mode">
    <div className="page-head"><div><h2>{symbol} · {frame}</h2><small>{row.name}</small></div>
      <strong>{close && 'Close '}{formatPrice(price)}</strong>
      <button disabled={busy} onClick={() => { if (!dirty || window.confirm('Discard these changes?')) exit() }}>Back to grid</button></div>
    <div className="review-targets">{slots.map((label, index) => {
      const cell = cells[label]
      return <button key={label} aria-pressed={slot === label} aria-keyshortcuts={String(index + 1)}
        disabled={busy || cell === 'locked'} data-edited={edits[label] !== undefined} onClick={() => arm(label)}>
        <span><kbd>{index + 1}</kbd> {label}</span>
        <strong>{edits[label] ?? (cell === 'locked' ? 'See Levels' : cell ? reviewPrice(cell) : '—')}</strong>
      </button>
    })}</div>
    <p className="muted">Choose 1–4, then click a price to set {slot}. Enter saves edits and moves on. U marks unchanged.</p>
    <div className="stock-plot">
      <CandleChart full primaryChart symbol={symbol} name={symbol} bars={recent} levels={displayed}
        price={price} quoteAt={accepted?.at ?? close?.at ?? now}
        interaction={{ enabled: !busy && !locked, drawing: true, pick: point => choose(point.price), move: () => {} }} />
    </div>
    {(error || (market && !bars?.length)) && <p role="alert">Candles unavailable. Grid entry is still available.</p>}
    <div className="review-suggestions">
      <label>Suggested levels
        <select aria-label="Suggested levels" value={suggestion?.label ?? ''} disabled={!suggestions.length || busy}
          onChange={event => { setPicked(event.target.value); event.currentTarget.blur() }}>
          {!suggestions.length && <option value="">{market || error ? 'Unavailable' : 'Loading…'}</option>}
          {suggestions.map(item => <option key={item.label} value={item.label}>{item.label} · {formatPrice(item.price)}</option>)}
        </select>
      </label>
      <button aria-keyshortcuts="A" disabled={busy || !suggestion || locked} onClick={() => choose(suggestion.price)}>
        Accept as {slot} <kbd>A</kbd></button>
      <small>{!oiError && snapshot?.status === 'ok'
        ? 'OI · ' + snapshot.expiry + ' · ' + new Date(snapshot.capturedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST'
        : snapshot || oiError ? 'OI unavailable' : 'Loading OI…'}</small>
    </div>
    <div className="actions">
      <button disabled={busy || dirty || !original.levels.length} aria-keyshortcuts="U" onClick={() => void advance(true)}>Unchanged <kbd>U</kbd></button>
      {dirty && <button disabled={busy} onClick={() => setEdits({})}>Reset <kbd>Esc</kbd></button>}
      <button className="primary" disabled={busy} aria-keyshortcuts="Enter" onClick={() => void advance(false)}>
        {dirty ? 'Save & next' : 'Next'} <kbd>Enter</kbd></button>
    </div>
  </section>
}
