'use client'

import type { SupabaseClient } from '@supabase/supabase-js'
import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import Link from 'next/link'
import { acceptQuote, positive } from '../../lib/core'
import { toCoreQuote } from '../../lib/providers/types'
import { dailyReferences, referenceLines, type ChartOverlays, type Frame, type ReferenceLine } from '../../lib/workspace/board'
import { timeframes, type Instrument, type SavedLevel } from '../../lib/workspace/model'
import { FuturesChange } from '../futures-oi'
import { ExpiryBadge, formatChange, formatPrice, marketTone } from '../market-format'
import { BacktestPanel, type BacktestAccess } from '../backtest-panel'
import { LevelEditor } from '../level-editor'
import { MotionSheet } from '../motion-sheet'
import { FlashPrice, TabUnderline } from '../ui-motion'
import { CandleChart } from './chart'
import { useChartData } from './use-chart-data'
import type { ChartPoint } from './chart-gestures'
import { ChartLevelPanel, type ChartLevelActions } from './chart-level-panel'
import { ChartReferencePanel, referenceTime } from './chart-reference-panel'

const mobileQuery = '(max-width: 767px)'
function subscribe(listener: () => void) {
  const query = matchMedia(mobileQuery)
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}
const isMobile = () => matchMedia(mobileQuery).matches
const desktop = () => false

type Draft = { level: SavedLevel; position?: ChartPoint }
function newLevel(symbol: string, timeframe: Frame, price: number, kind: 'support' | 'resistance', label: string): SavedLevel {
  return { id: crypto.randomUUID(), symbol, timeframe, kind, label, low: price, high: price, active: true, revision: 1, notes: '', tags: [] }
}

export function FullChart({ instrument, levels, frame, demo, backtest, database, ...actions }: ChartLevelActions & {
  instrument: Instrument; levels: SavedLevel[]; frame: Frame; demo: boolean; backtest: BacktestAccess; database: SupabaseClient | null
}) {
  const [timeframe, setTimeframe] = useState(frame)
  const [overlays, setOverlays] = useState<ChartOverlays>({ previousDay: true, periods: false, pivots: false, oi: false })
  const [hidden, setHidden] = useState<string[]>([])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [drawing, setDrawing] = useState(false)
  const [anchor, setAnchor] = useState<ChartPoint | null>(null)
  const [prompt, setPrompt] = useState('')
  const [sheetOpen, setSheetOpen] = useState(false)
  const [panel, setPanel] = useState<'levels' | 'references'>('levels')
  const popup = useRef<HTMLDivElement>(null)
  const mobile = useSyncExternalStore(subscribe, isMobile, desktop)
  const { symbol } = instrument
  const { market, now, error, oi, oiError } = useChartData(demo, [symbol], timeframe, {
    ...overlays, previousDay: true,
  }, true)
  const lines = useMemo(() => referenceLines(market?.candles[symbol + ':1D'] ?? [], now, overlays, oi[symbol], market?.calendar),
    [market, now, overlays, oi, symbol])
  const sourceTimes = dailyReferences(market?.candles[symbol + ':1D'] ?? [], now, market?.calendar).source
  const displayed = useMemo(() => lines.filter(line => !hidden.includes(line.label)), [lines, hidden])
  const bars = market?.candles[symbol + ':' + timeframe]
  const recent = useMemo(() => bars?.slice(-180), [bars])
  const saved = useMemo(() => levels.filter(level => level.symbol === symbol), [levels, symbol])
  const [focusTarget, setFocusTarget] = useState('')
  const revealLevel = useEffectEvent(() => {
    const target = window.location.hash.slice(1)
    if (!saved.some(level => target === 'level-' + level.id)) return
    setPanel('levels')
    setFocusTarget(target)
    if (mobile) setSheetOpen(true)
  })
  useEffect(() => {
    const reveal = () => revealLevel()
    const frame = requestAnimationFrame(reveal)
    window.addEventListener('hashchange', reveal)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('hashchange', reveal)
    }
  }, [mobile, symbol])
  // The mobile list mounts inside the modal. Wait for its focus trap before
  // moving focus from the Done button to the requested level.
  useEffect(() => {
    if (!focusTarget || (mobile && !sheetOpen)) return
    const frame = requestAnimationFrame(() => {
      const item = document.getElementById(focusTarget)
      item?.focus()
      item?.scrollIntoView({ block: 'center' })
      setFocusTarget('')
    })
    return () => cancelAnimationFrame(frame)
  }, [focusTarget, mobile, sheetOpen])
  const active = useMemo(() => saved.filter(level => level.active), [saved])
  const quote = market?.quotes[symbol]
  const accepted = acceptQuote(quote ? toCoreQuote(quote) : null, now, undefined, market?.calendar)
  const closed = market?.isOpen === false
  const closing = closed ? market.closedPrices?.[symbol] : undefined
  const price = accepted?.price ?? closing?.price
  const at = accepted?.at ?? closing?.at ?? now
  const lastKnown = price ?? bars?.at(-1)?.close
  const previous = quote?.previousClose
  const change = accepted && price !== undefined && previous !== undefined && positive(previous) ? (price / previous - 1) * 100 : undefined
  const expiry = market?.expiry[symbol]
  const prefix = demo ? '/demo' : ''
  const { busy, persist, run } = actions

  function cancel() {
    setDraft(null)
    setDrawing(false)
    setAnchor(null)
    setPrompt('')
  }

  function switchFrame(next: Frame) {
    cancel()
    setTimeframe(next)
  }

  function start(kind: 'support' | 'resistance') {
    if (busy || lastKnown === undefined) return
    cancel()
    setDraft({ level: newLevel(symbol, timeframe, lastKnown, kind, kind === 'support' ? 'S1' : 'R1') })
  }

  function pick(position: ChartPoint) {
    if (drawing) {
      if (!anchor) {
        setAnchor(position)
        setPrompt('Click a different candle for the second anchor.')
        return
      }
      if (anchor.at === position.at) {
        setPrompt('Choose a different candle for the second anchor.')
        return
      }
      const base = newLevel(symbol, timeframe, position.price, 'support', 'Trendline')
      cancel()
      setDraft({ position, level: {
        ...base, kind: 'trendline', trend_role: 'support',
        t1: anchor.at, p1: anchor.price, t2: position.at, p2: position.price,
      } })
      return
    }
    const kind = lastKnown === undefined || position.price <= lastKnown ? 'support' : 'resistance'
    setDraft({ position, level: newLevel(symbol, timeframe, position.price, kind, kind === 'support' ? 'S1' : 'R1') })
  }

  function adopt(line: ReferenceLine) {
    const kind = line.role ?? (lastKnown !== undefined && line.price > lastKnown ? 'resistance' : 'support')
    const snapshot = oi[symbol]
    const asOf = line.kind !== 'period' ? sourceTimes.day :
      line.label.startsWith('Weekly') ? sourceTimes.week : sourceTimes.month
    const source = line.kind === 'oi' && snapshot?.status === 'ok'
      ? 'Provider OI · ' + referenceTime(snapshot.capturedAt) + ' · Expiry ' + snapshot.expiry
      : '1D candles' + (asOf ? ' · ' + referenceTime(asOf) : '')
    setSheetOpen(false)
    cancel()
    setDraft({ level: { ...newLevel(symbol, timeframe, line.price, kind, line.label + ' reference'),
      notes: 'Adopted ' + line.label + ' · ' + source } })
  }

  function focusEditor() {
    popup.current?.querySelector<HTMLElement>('input:not([type=hidden]),select')?.focus()
  }

  useEffect(() => {
    if (draft) focusEditor()
  }, [draft])

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented) return
      if (event.key === 'Escape') { cancel(); return }
      if (mobile || event.altKey || event.ctrlKey || event.metaKey || event.repeat ||
        document.querySelector('dialog[open]') || (event.target instanceof HTMLElement &&
          (event.target.isContentEditable || event.target.closest('input,select,textarea')))) return
      const index = Number(event.key) - 1
      if (/^[1-5]$/.test(event.key)) { event.preventDefault(); switchFrame(timeframes[index]) }
      if (event.key.toLowerCase() === 's') { event.preventDefault(); start('support') }
      if (event.key.toLowerCase() === 'r') { event.preventDefault(); start('resistance') }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  })

  const management = <div className="chart-panel-content">
    <div className="chart-panel-tabs" role="group" aria-label="Chart panels">
      <button type="button" aria-pressed={panel === 'levels'} onClick={() => setPanel('levels')}>My levels <span>{saved.length}</span>
        {panel === 'levels' && <TabUnderline group="chart-panel-tab" />}</button>
      <button type="button" aria-pressed={panel === 'references'} onClick={() => setPanel('references')}>References
        {panel === 'references' && <TabUnderline group="chart-panel-tab" />}</button>
    </div>
    {panel === 'levels' ? <ChartLevelPanel {...actions} levels={saved} active={active} at={at} price={price} /> :
      <ChartReferencePanel {...{ lines, overlays, setOverlays, hidden, now, sourceTimes, oiError, adopt, busy }} oi={oi[symbol]}
        toggle={label => setHidden(hidden.includes(label) ? hidden.filter(item => item !== label) : [...hidden, label])} />}
  </div>

  return <section className="stock-chart">
    <header className="stock-chart-header">
      <div>
        <div className="chart-jump-links">
          <Link className="chart-board-link" href={prefix + '/board'}>← Watch Board</Link>
          <a className="chart-board-link" href="#historical-backtest">Test my levels on history</a>
        </div>
        <div className="stock-identity">
          <span className={'symbol-avatar avatar-' + (symbol.charCodeAt(0) % 3)} aria-hidden="true">{symbol.slice(0, 2)}</span>
          <div><h1>{symbol}</h1><p>{instrument.name}</p></div>
        </div>
      </div>
      <div className="stock-quote">
        <div><FlashPrice price={price} live={!!accepted}>{formatPrice(price)}</FlashPrice>{closed && <span className="chip">Market closed</span>}
          {change !== undefined && <span className={'market-' + marketTone(change)}>{formatChange(change)}</span>}</div>
        <FuturesChange samples={market?.futuresOi?.[symbol]} now={now} />
        <small>{instrument.sector} · Lot {instrument.lot}{expiry && <> · Expiry <ExpiryBadge date={expiry} /></>}</small>
      </div>
    </header>
    {error && <p role="status">Market data is unavailable.</p>}
    <div className="stock-chart-grid">
      <div className="stock-plot-card">
        <div className="stock-plot-toolbar">
          <div className="chart-timeframes" role="group" aria-label="Chart timeframe">
            {timeframes.map((tf, index) => <button key={tf} type="button" aria-pressed={timeframe === tf}
              aria-keyshortcuts={String(index + 1)} onClick={() => switchFrame(tf)}>{tf}
              {timeframe === tf && <TabUnderline group="chart-timeframe-tab" />}</button>)}
          </div>
          <div className="actions">
            <button type="button" disabled={busy || !recent?.length} aria-pressed={drawing} onClick={() => {
              cancel()
              if (!drawing) { setDrawing(true); setPrompt('Click the chart for the first anchor.') }
            }}>Draw trendline</button>
            <button className="primary" type="button" aria-keyshortcuts="S R" disabled={busy || lastKnown === undefined}
              onClick={() => start('support')}>Add level</button>
            {mobile && <button type="button" aria-haspopup="dialog" onClick={() => {
              cancel()
              setSheetOpen(true)
            }}>My levels</button>}
          </div>
        </div>
        <div className="stock-plot">
          <CandleChart symbol={symbol} name={instrument.name} price={price} quoteAt={accepted?.at ?? closing?.at} database={database} primaryChart bars={recent} levels={active} lines={displayed} anchor={anchor} full
            interaction={{ enabled: !busy && !draft && !sheetOpen, drawing, pick,
              move: level => { void run(() => persist([level])) } }} />
          {draft && <div className="chart-add-popover" role="dialog" aria-label="Add level" ref={popup}
            style={draft.position ? { '--point-x': draft.position.x + 'px', '--point-y': draft.position.y + 'px' } as CSSProperties : undefined}>
            <LevelEditor key={draft.level.id} catalog={actions.catalog} draft={draft.level} busy={busy} compact
              cancel={cancel} save={async level => { if (await run(() => persist([level]))) cancel() }} />
          </div>}
        </div>
        <div className="stock-plot-foot"><span>Volume</span>
          {prompt ? <span role="status">{prompt} <button type="button" onClick={cancel}>Cancel</button></span> :
            <span className="chart-desktop-hint">Click to add · Drag to move · S / R to add · 1–5 for timeframe</span>}</div>
      </div>
      <MotionSheet open={sheetOpen && mobile} mobile label="Chart levels" title={symbol + ' levels'}
        bodyClass="chart-sheet-body" dismiss={() => setSheetOpen(false)}
        onClosed={() => { setSheetOpen(false); focusEditor() }}>
        {management}
      </MotionSheet>
      {!mobile && <aside className="stock-side-panel" aria-label="Chart levels">{management}</aside>}
    </div>
    <BacktestPanel {...{ demo, symbol, levels }} catalog={actions.catalog} access={backtest} defaultFrame={timeframe} />
  </section>
}
