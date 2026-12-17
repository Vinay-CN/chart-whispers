'use client'

import { useEffect, useRef, useState, memo } from 'react'
import {
  CandlestickSeries, ColorType, createChart, type IChartApi, type ISeriesApi, type ISeriesPrimitive,
  type IPrimitivePaneRenderer, type UTCTimestamp, type Time, type TickMarkType,
} from 'lightweight-charts'
import { boundsAt } from '../../lib/core'
import type { Candle } from '../../lib/providers/types'
import type { SavedLevel } from '../../lib/workspace/model'
import type { referenceLines } from '../../lib/workspace/board'

type ReferenceLine = ReturnType<typeof referenceLines>[number]
const noBars: readonly Candle[] = []
const noLines: readonly ReferenceLine[] = []
const timestamp = (at: number) => Math.floor(at / 1000) as UTCTimestamp

type DrawData = { bars: readonly Candle[]; levels: readonly SavedLevel[]; lines: readonly ReferenceLine[]; full: boolean }

function drawingPrimitive(chart: IChartApi, series: ISeriesApi<'Candlestick'>, data: () => DrawData) {
  const draw: IPrimitivePaneRenderer['draw'] = target => target.useMediaCoordinateSpace(({ context, mediaSize }) => {
    const { bars, levels, lines, full } = data()
    if (!bars.length) return
    const first = bars[0].closeAt
    const last = bars[bars.length - 1].closeAt
    const width = mediaSize.width
    context.save()
    context.lineWidth = 1
    context.font = '11px system-ui'
    const stroke = (x1: number, y1: number, x2: number, y2: number) => {
      context.beginPath()
      context.moveTo(x1, y1)
      context.lineTo(x2, y2)
      context.stroke()
    }
    for (const level of levels) {
      const start = level.kind === 'trendline' ? bars.find(bar => boundsAt(level, bar.closeAt))?.closeAt : first
      const b = start === undefined ? null : boundsAt(level, start)
      if (!b) continue
      const role = b.role === 'support'
      context.strokeStyle = role ? '#159977' : '#e37d38'
      const low = series.priceToCoordinate(b.low)
      const high = series.priceToCoordinate(b.high)
      if (low === null || high === null) continue
      if (level.kind === 'trendline') {
        const endAt = boundsAt(level, last) ? last : bars.findLast(bar => boundsAt(level, bar.closeAt))?.closeAt
        const end = endAt === undefined ? null : boundsAt(level, endAt)
        const x1 = start === undefined ? null : chart.timeScale().timeToCoordinate(timestamp(start))
        const x2 = endAt === undefined ? null : chart.timeScale().timeToCoordinate(timestamp(endAt))
        const y2 = end ? series.priceToCoordinate(end.low) : null
        if (x1 !== null && x2 !== null && y2 !== null) stroke(x1, low, x2, y2)
      } else {
        if (b.low !== b.high) {
          context.fillStyle = role ? 'rgba(21, 153, 119, .16)' : 'rgba(227, 125, 56, .16)'
          context.fillRect(0, high, width, low - high)
          stroke(0, high, width, high)
        }
        stroke(0, low, width, low)
      }
    }
    context.setLineDash([5, 4])
    for (const line of lines) {
      const y = series.priceToCoordinate(line.price)
      if (y === null || y < 0 || y > mediaSize.height) continue
      context.strokeStyle = line.kind === 'oi' ? '#9a69db' : line.kind === 'pivot' ? '#6477d9' : '#57869d'
      stroke(0, y, width, y)
      if (full) {
        context.fillStyle = context.strokeStyle
        context.fillText(line.label, 6, y - 3)
      }
    }
    context.restore()
  })
  const pane = { renderer: () => ({ draw }) }
  let update: (() => void) | undefined
  const primitive: ISeriesPrimitive = {
    paneViews: () => [pane],
    attached: params => { update = params.requestUpdate },
    detached: () => { update = undefined },
  }
  return { primitive, redraw: () => update?.() }
}

const dateFormat = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' })
const timeFormat = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

export const CandleChart = memo(function CandleChart({ bars = noBars, levels, lines = noLines, full = false, symbol }: {
  bars?: readonly Candle[]; levels: readonly SavedLevel[]; lines?: readonly ReferenceLine[]; full?: boolean; symbol: string
}) {
  const host = useRef<HTMLDivElement>(null)
  const instance = useRef<{ series: ISeriesApi<'Candlestick'>; chart: IChartApi; lastData: readonly Candle[] | null; redraw: () => void } | null>(null)
  const drawing = useRef<DrawData>({ bars: noBars, levels: [], lines: noLines, full })
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!host.current) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVisible(true); observer.disconnect() }
    })
    observer.observe(host.current)
    return () => observer.disconnect()
  }, [])

  // The viewport placeholder stays mounted even when no chart is needed yet.
  const canMount = visible && bars.length > 0
  useEffect(() => {
    if (!canMount || !host.current) return
    const element = host.current
    const chart = createChart(element, {
      autoSize: true,
      handleScroll: full, handleScale: full,
      rightPriceScale: { borderVisible: false },
      timeScale: {
        borderVisible: false, timeVisible: true, secondsVisible: false,
        tickMarkFormatter: (t: Time, type: TickMarkType) => typeof t === 'number' ? (type >= 3 ? timeFormat : dateFormat).format(t * 1000) : null,
      },
      localization: { timeFormatter: (t: Time) => typeof t === 'number' ? dateFormat.format(t * 1000) + ' ' + timeFormat.format(t * 1000) + ' IST' : String(t) },
      layout: { fontSize: full ? 12 : 10, attributionLogo: true },
    })
    const series = chart.addSeries(CandlestickSeries, {
      upColor: '#159977', downColor: '#c75562', borderVisible: false,
      wickUpColor: '#159977', wickDownColor: '#c75562', priceLineVisible: false, lastValueVisible: full,
    })
    const { primitive, redraw } = drawingPrimitive(chart, series, () => drawing.current)
    series.attachPrimitive(primitive)
    instance.current = { series, chart, lastData: null, redraw }
    function applyTheme() {
      const css = getComputedStyle(element)
      const surface = css.getPropertyValue('--surface').trim()
      const muted = css.getPropertyValue('--muted').trim()
      const border = css.getPropertyValue('--line').trim()
      chart.applyOptions({
        layout: { background: { type: ColorType.Solid, color: surface }, textColor: muted },
        grid: { vertLines: { visible: false }, horzLines: { color: border } },
      })
    }
    applyTheme()
    const theme = new MutationObserver(applyTheme)
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    const media = matchMedia('(prefers-color-scheme: dark)')
    media.addEventListener('change', applyTheme)
    return () => {
      instance.current = null
      theme.disconnect()
      media.removeEventListener('change', applyTheme)
      chart.remove()
    }
  }, [canMount, full])

  useEffect(() => {
    const current = instance.current
    if (!current) return
    drawing.current = { bars, levels, lines, full }
    // The market snapshot can contain an unchanged series on consecutive polls.
    if (!current.lastData || JSON.stringify(current.lastData) !== JSON.stringify(bars)) {
      const resetView = !current.lastData || current.lastData[0]?.timeframe !== bars[0]?.timeframe
      current.series.setData(bars.map(bar => ({
        time: timestamp(bar.closeAt), open: bar.open, high: bar.high, low: bar.low, close: bar.close,
      })))
      current.lastData = bars
      if (resetView || !full) current.chart.timeScale().fitContent()
    } else current.redraw()
  }, [bars, levels, lines, full, canMount])

  return <div className="chart-area" ref={host} aria-label={symbol + ' candlestick chart'} data-chart-mounted={canMount ? 'true' : undefined}>
    {!canMount && <div className="chart-placeholder">{bars.length ? 'Chart preview' : 'Waiting for candles'}</div>}
  </div>
})
