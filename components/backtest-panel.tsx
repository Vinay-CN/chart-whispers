'use client'

import { useEffect, useRef, useState } from 'react'
import { sessionDate, type Calendar } from '../lib/core'
import { backtest, missingCandles, replayCandles, type BacktestPeriod, type ReplayRange,
  type ReplayResult, type ReplaySettings, type Touch } from '../lib/core/backtest'
import { outcomeCounts } from '../lib/core/stats'
import type { Candle } from '../lib/providers/types'
import { timeframes, type Instrument, type SavedLevel } from '../lib/workspace/model'
import { referenceLines, type Frame } from '../lib/workspace/board'
import { CandleChart } from './board/chart'

export type BacktestRecord = {
  id: string; level_id: string; timeframe: Frame; from_at: string; to_at: string
  result: ReplayResult & {
    runId: string; level: Omit<SavedLevel, 'notes' | 'tags' | 'lastReviewedAt' | 'createdAt'>;
    months: BacktestPeriod; scope: string; unavailableSymbols: string[]; candles: number; missing: number; settings: ReplaySettings; method: 'candle-range-v1'
  }
}

export type BacktestAccess = { settings: ReplaySettings; save: (rows: BacktestRecord[]) => Promise<void> }
type Run = {
  range: ReplayRange; months: BacktestPeriod; frame: Frame; scope: string; rows: BacktestRecord[]; unavailable: string[]; calendar?: Calendar
}

async function history(demo: boolean, symbol: string, timeframe: Frame, months: BacktestPeriod, signal: AbortSignal, through?: number) {
  const response = await fetch('/api/backtest', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ demo, symbol, timeframe, months, through }), signal,
  })
  if (!response.ok) throw new Error('Historical candles are unavailable.')
  const { candles, range, calendar }: { candles: Candle[]; range: ReplayRange; calendar?: Calendar } = await response.json()
  return { bars: replayCandles(candles, timeframe, range, calendar), range, calendar }
}

function ReplayChart({ symbol, name, bars, levels, touches, demo, run }: {
  symbol: string; name?: string; bars: Candle[]; levels: SavedLevel[]; touches: Touch[]; demo: boolean; run: Run
}) {
  const [previousDay, setPreviousDay] = useState(false)
  const [pivots, setPivots] = useState(false)
  const [daily, setDaily] = useState<Candle[] | null>(null)
  const [error, setError] = useState(false)
  const wantsHistory = (previousDay || pivots) && run.frame !== '1D'
  const { months, range: { through } } = run
  useEffect(() => {
    if (!wantsHistory || daily || error) return
    const controller = new AbortController()
    history(demo, symbol, '1D', months, controller.signal, through).then(
      ({ bars }) => { if (!controller.signal.aborted) setDaily(bars) },
      () => { if (!controller.signal.aborted) setError(true) },
    )
    return () => controller.abort()
  }, [wantsHistory, daily, error, demo, symbol, months, through])
  const levelHistory = Object.fromEntries(run.rows.filter(row => row.result.level.symbol === symbol).map(({ level_id, result }) =>
    [level_id, { touchedAt: result.touches.at(-1)?.at ?? null, rate: outcomeCounts(result.respected, result.broken).rate }]))
  const referenceBars = run.frame === '1D' ? bars : daily
  const lines = referenceBars ? referenceLines(referenceBars, through, { previousDay, pivots, oi: false }, undefined, run.calendar) : []
  return <>
    <fieldset className="overlay-controls actions replay-overlays">
      <legend>Historical reference levels at replay end</legend>
      <label className="check"><input type="checkbox" checked={previousDay} onChange={event => setPreviousDay(event.target.checked)} />PDH / PDL</label>
      <label className="check"><input type="checkbox" checked={pivots} onChange={event => setPivots(event.target.checked)} />Pivots / CPR</label>
    </fieldset>
    {wantsHistory && !daily && <small role="status">{error ? 'Historical reference levels are unavailable.' : 'Loading daily candles…'}</small>}
    <div className="backtest-plot"><CandleChart full history={levelHistory} {...{ symbol, name, bars, levels, lines, touches }} /></div>
  </>
}

export function formatRate(rate: number | null) {
  return rate === null ? '—' : new Intl.NumberFormat('en-IN', { style: 'percent', maximumFractionDigits: 1 }).format(rate)
}

export function BacktestPanel({ demo, levels, catalog, symbol, defaultFrame = '1D', access }: {
  demo: boolean; levels: readonly SavedLevel[]; catalog: readonly Instrument[]; symbol?: string; defaultFrame?: Frame; access: BacktestAccess
}) {
  const active = levels.filter(level => level.active)
  const options = [...new Set(active.map(level => level.symbol))].sort()
  const stocks = new Set(catalog.filter(item => item.type === 'stock').map(item => item.symbol))
  const [scope, setScope] = useState(symbol ?? '')
  const selection = symbol ?? (options.includes(scope) || scope === '*' ? scope : options[0] ?? '')
  const [months, setMonths] = useState<BacktestPeriod>(3)
  const [frame, setFrame] = useState(defaultFrame)
  const [pending, setPending] = useState('')
  const [message, setMessage] = useState('')
  const [result, setResult] = useState<Run | null>(null)
  const [chart, setChart] = useState<{ symbol: string; bars: Candle[] } | null>(null)
  const [chartError, setChartError] = useState('')
  const [chartLoading, setChartLoading] = useState(false)
  const [unsaved, setUnsaved] = useState(false)
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])
  const inputs = active.filter(level => selection === '*' ? stocks.has(level.symbol) : level.symbol === selection)
  const resultsSymbols = [...new Set(result?.rows.map(row => row.result.level.symbol))]
  const selectedRows = result?.rows.filter(row => row.result.level.symbol === chart?.symbol) ?? []
  const selectedLevels = selectedRows.map(({ result: { level } }) => ({ ...level, notes: '', tags: [] }))
  const markers = selectedRows.flatMap(row => row.result.touches)
  const counts = result?.rows.reduce((sum, row) => ({
    respected: sum.respected + row.result.respected, broken: sum.broken + row.result.broken,
    touches: sum.touches + row.result.touches.length, unresolved: sum.unresolved + row.result.unresolved,
  }), { respected: 0, broken: 0, touches: 0, unresolved: 0 })

  async function save(rows: BacktestRecord[]) {
    try {
      await access.save(rows)
      setUnsaved(false)
      setMessage(demo ? 'Run saved on this device.' : 'Run saved to your account.')
    } catch {
      setUnsaved(true)
      setMessage('These results could not be saved. Try saving again.')
    }
  }

  async function run() {
    if (!inputs.length || pending) return
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setResult(null)
    setChart(null)
    setChartError('')
    setChartLoading(false)
    setUnsaved(false)
    setMessage('')
    const symbols = [...new Set(inputs.map(level => level.symbol))]
    let range: ReplayRange | undefined
    let calendar: Calendar | undefined
    let preview: { symbol: string; bars: Candle[] } | undefined
    const rows: BacktestRecord[] = []
    const unavailable: string[] = []
    const runId = crypto.randomUUID()
    for (const [index, ticker] of symbols.entries()) {
      setPending(`Loading ${ticker} (${index + 1} of ${symbols.length})…`)
      try {
        const data = await history(demo, ticker, frame, months, controller.signal, range?.through)
        range ??= data.range
        calendar ??= data.calendar
        if (!data.bars.length) { unavailable.push(ticker); continue }
        preview ??= { symbol: ticker, bars: data.bars }
        const missing = missingCandles(data.bars, frame, range, calendar)
        for (const saved of inputs.filter(level => level.symbol === ticker)) {
          const { id, symbol, label, kind, trend_role, low, high, t1, t2, p1, p2, active, revision, timeframe } = saved
          const level = { id, symbol, label, kind, trend_role, low, high, t1, t2, p1, p2, active, revision, timeframe }
          rows.push({
            id: crypto.randomUUID(), level_id: id, timeframe: frame, from_at: new Date(range.from).toISOString(), to_at: new Date(range.through).toISOString(),
            result: { ...backtest(level, data.bars, frame, range, access.settings, calendar), runId, level,
              months, scope: selection, unavailableSymbols: unavailable, candles: data.bars.length, missing, settings: access.settings, method: 'candle-range-v1' },
          })
        }
      } catch {
        if (controller.signal.aborted) return
        unavailable.push(ticker)
      }
    }
    if (range && preview) {
      setChart(preview)
      setResult({ range, months, frame, scope: selection, rows, unavailable, calendar })
      await save(rows)
    } else setMessage('No completed candles were available for the selected period.')
    setPending('')
  }

  async function changeChart(ticker: string) {
    if (!result || ticker === chart?.symbol) return
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setChartError('')
    setChart({ symbol: ticker, bars: [] })
    setChartLoading(true)
    try {
      const { bars } = await history(demo, ticker, result.frame, result.months, controller.signal, result.range.through)
      setChart({ symbol: ticker, bars })
      if (!bars.length) setChartError('Chart candles are unavailable.')
    } catch {
      if (!controller.signal.aborted) setChartError('Chart candles are unavailable.')
    } finally {
      if (!controller.signal.aborted) setChartLoading(false)
    }
  }

  return <section id="historical-backtest" className="summary-card backtest-panel" aria-labelledby="backtest-heading">
    <h2 id="backtest-heading">Test my levels on history</h2>
    <p className="muted">Replay your current active levels on completed candles with the selected timeframe.</p>
    <form className="backtest-controls" onSubmit={event => { event.preventDefault(); void run() }}>
      {!symbol && <label>Stock
        <select value={selection} onChange={event => setScope(event.target.value)} disabled={!!pending || !options.length}>
          {!options.length && <option value="">No active levels</option>}
          {options.map(ticker => <option key={ticker}>{ticker}</option>)}
          {options.some(ticker => stocks.has(ticker)) && <option value="*">All stocks with active levels</option>}
        </select>
      </label>}
      <label>Period<select value={months} disabled={!!pending} onChange={event => setMonths(Number(event.target.value) as BacktestPeriod)}>
        <option value="1">1M</option><option value="3">3M</option><option value="6">6M</option>
      </select></label>
      <label>Replay timeframe<select value={frame} disabled={!!pending} onChange={event => setFrame(event.target.value as Frame)}>
        {timeframes.map(tf => <option key={tf}>{tf}</option>)}
      </select></label>
      <button type="submit" className="primary" disabled={!!pending || !inputs.length}>Run backtest</button>
    </form>
    <details className="replay-method">
      <summary>Replay assumptions</summary>
      <p>Each completed candle gives one observation. A qualifying close takes priority over a touch. Otherwise,
        the candle range can establish contact with the level at its close timestamp. A later observation can resolve a touch.
        Exact movement within a candle is unknown. Missing candles are skipped. Historical runs apply today’s level geometry.</p>
    </details>
    {(!inputs.length || pending || message) && <p role="status" className="muted">{pending || message || 'Add an active level to run a backtest.'}</p>}
    {unsaved && result && <button type="button" disabled={!!pending} onClick={() => {
      setPending('Saving…')
      void save(result.rows).finally(() => setPending(''))
    }}>Retry save</button>}
    {result && counts && <section className="backtest-results" aria-label="Backtest results">
      <div>
        <h3>{result.scope === '*' ? 'All stocks' : result.scope} · {result.months}M · {result.frame}</h3>
        <small>{sessionDate(result.range.from)} to {sessionDate(result.range.through)} IST</small>
      </div>
      <dl className="backtest-totals">
        <div><dt>Touches</dt><dd>{counts.touches}</dd></div>
        <div><dt>Respected</dt><dd>{counts.respected}</dd></div>
        <div><dt>Broken</dt><dd>{counts.broken}</dd></div>
        <div><dt>Unresolved</dt><dd>{counts.unresolved}</dd></div>
        <div><dt>Hit rate</dt><dd>{formatRate(outcomeCounts(counts.respected, counts.broken).rate)}</dd></div>
      </dl>
      {result.unavailable.length > 0 && <p>Results omit unavailable symbols {result.unavailable.join(', ')}.</p>}
      {resultsSymbols.length > 1 && <label className="backtest-symbol">Chart stock
        <select value={chart?.symbol} onChange={event => void changeChart(event.target.value)}>
          {resultsSymbols.map(ticker => <option key={ticker}>{ticker}</option>)}
        </select>
      </label>}
      {chart && <div className="backtest-chart-info">
        <small>{chart.symbol} · {selectedRows[0]?.result.candles} completed candles · {selectedRows[0]?.result.missing} missing · {markers.length} touch markers</small>
        {chartLoading || chartError ? <p role="status">{chartError || 'Loading chart…'}</p> :
          <ReplayChart key={chart.symbol + selectedRows[0]?.result.runId} demo={demo} run={result} symbol={chart.symbol}
            name={catalog.find(item => item.symbol === chart.symbol)?.name} bars={chart.bars} levels={selectedLevels} touches={markers} />}
      </div>}
    </section>}
  </section>
}
