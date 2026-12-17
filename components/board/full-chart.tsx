'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { acceptQuote } from '../../lib/core'
import { toCoreQuote } from '../../lib/providers/types'
import { boardDefaults, referenceLines, type Frame } from '../../lib/workspace/board'
import { timeframes, type Instrument, type SavedLevel } from '../../lib/workspace/model'
import { ExpiryBadge, formatPrice } from '../market-format'
import { OverlayControls } from './watch-board'
import { CandleChart } from './chart'
import { useChartData } from './use-chart-data'

export function FullChart({ instrument, levels, frame, demo }: {
  instrument: Instrument; levels: SavedLevel[]; frame: Frame; demo: boolean
}) {
  const [timeframe, setTimeframe] = useState(frame)
  const [overlays, setOverlays] = useState(boardDefaults.overlays)
  const { symbol } = instrument
  const { market, now, error, oi, oiError } = useChartData(demo, [symbol], timeframe, overlays, true)
  const lines = useMemo(() => referenceLines(market?.candles[symbol + ':1D'] ?? [], now, overlays, oi[symbol]),
    [market, now, overlays, oi, symbol])
  const bars = market?.candles[symbol + ':' + timeframe]
  const recent = useMemo(() => bars?.slice(-180), [bars])
  const active = useMemo(() => levels.filter(level => level.active && level.symbol === symbol), [levels, symbol])
  const quote = market?.quotes[symbol]
  const price = acceptQuote(quote ? toCoreQuote(quote) : null, now)?.price
  const expiry = market?.expiry[symbol]
  const prefix = demo ? '/demo' : ''
  return <section className="stack">
    <div className="page-head"><div><Link href={prefix + '/board'}>Watch Board</Link><h1>{symbol}</h1><p>{instrument.name} · {instrument.sector}</p></div>
      <div className="chart-head-price"><strong>{formatPrice(price)}</strong><small>Lot {instrument.lot}</small>{expiry && <ExpiryBadge date={expiry} />}</div></div>
    <div className="panel actions board-controls"><label>Chart timeframe
      <select value={timeframe} onChange={e => setTimeframe(e.target.value as Frame)}>{timeframes.map(tf => <option key={tf}>{tf}</option>)}</select>
    </label><OverlayControls overlays={overlays} onChange={setOverlays} />
      <Link className="button" href={prefix + '/levels'}>Manage levels</Link></div>
    {error && <p role="status">Market data is unavailable.</p>}
    <div className="full-chart panel"><CandleChart symbol={symbol} bars={recent} levels={active} lines={lines} full /></div>
    {overlays.oi && (!oi[symbol] || oi[symbol].status !== 'ok') &&
      <p role="status">{oiError || oi[symbol] ? 'Option OI is unavailable for this expiry.' : 'Loading OI…'}</p>}
    {lines.length > 0 && <div className="panel actions" aria-label="Current reference levels">
      {lines.map(line => <span className="chip" key={line.label}>{line.label} {formatPrice(line.price)}</span>)}</div>}
  </section>
}
