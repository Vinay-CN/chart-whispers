'use client'

import { useEffect, useRef, useState, memo } from 'react'
import {
  AreaSeries, CandlestickSeries, ColorType, createChart, type IChartApi, type ISeriesApi, type ISeriesPrimitive,
  type IPrimitivePaneRenderer, type UTCTimestamp, type Time, type TickMarkType,
} from 'lightweight-charts'
import { boundsAt } from '../../lib/core'
import type { Candle } from '../../lib/providers/types'
import type { SavedLevel } from '../../lib/workspace/model'
import type { referenceLines } from '../../lib/workspace/board'
import { formatNumber, marketTone } from '../market-format'

type ReferenceLine = ReturnType<typeof referenceLines>[number]
const noBars: readonly Candle[] = []
const noLines: readonly ReferenceLine[] = []
const timestamp = (at: number) => Math.floor(at / 1000) as UTCTimestamp
type Series = ISeriesApi<'Candlestick'> | ISeriesApi<'Area'>
type DrawData = { bars: readonly Candle[]; levels: readonly SavedLevel[]; lines: readonly ReferenceLine[]; full: boolean }

function drawingPrimitive(chart: IChartApi, series: Series, data: () => DrawData, color: (token: string) => string) {
  const draw: IPrimitivePaneRenderer['draw'] = target => target.useMediaCoordinateSpace(({ context, mediaSize }) => {
    const { bars, levels, lines, full } = data()
    if (!bars.length) return
    const first = bars[0].closeAt
    const last = bars[bars.length - 1].closeAt
    const { width, height } = mediaSize
    const tags: { label: string; color: string; fill: string; y: number }[] = []
    const palette = {
      support: { line: color('--up'), fill: color('--up-bg'), ink: color('--up-ink') },
      resistance: { line: color('--down'), fill: color('--down-bg'), ink: color('--down-ink') },
    }
    context.save()
    context.lineWidth = 1
    context.font = '600 10px Inter, sans-serif'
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
      const tone = palette[b.role]
      context.strokeStyle = tone.line
      context.setLineDash(full ? [] : [4, 4])
      const low = series.priceToCoordinate(b.low)
      const high = series.priceToCoordinate(b.high)
      if (low === null || high === null) continue
      let tagAt = high + (low - high) / 2
      let price = b.low === b.high ? formatNumber(b.low) : formatNumber(b.low) + '–' + formatNumber(b.high)
      if (level.kind === 'trendline') {
        const endAt = boundsAt(level, last) ? last : bars.findLast(bar => boundsAt(level, bar.closeAt))?.closeAt
        const end = endAt === undefined ? null : boundsAt(level, endAt)
        const x1 = start === undefined ? null : chart.timeScale().timeToCoordinate(timestamp(start))
        const x2 = endAt === undefined ? null : chart.timeScale().timeToCoordinate(timestamp(endAt))
        const y2 = end ? series.priceToCoordinate(end.low) : null
        if (x1 === null || x2 === null || y2 === null || !end) continue
        stroke(x1, low, x2, y2)
        tagAt = y2
        price = formatNumber(end.low)
      } else {
        if (b.low !== b.high) {
          context.fillStyle = tone.fill
          context.globalAlpha = .7
          context.fillRect(0, high, width, low - high)
          context.globalAlpha = 1
          stroke(0, high, width, high)
        }
        stroke(0, low, width, low)
      }
      if (!full) {
        const primary = level.label === 'S1' || level.label === 'R1'
        tags.push({ label: level.label + ' ' + price, color: primary ? color('--accent-ink') : tone.ink,
          fill: primary ? tone.ink : tone.fill, y: tagAt })
      }
    }
    context.setLineDash([5, 4])
    for (const line of lines) {
      const y = series.priceToCoordinate(line.price)
      if (y === null || y < 0 || y > height) continue
      context.strokeStyle = color(line.kind === 'oi' ? '--chart-oi' : line.kind === 'pivot' ? '--chart-pivot' : '--chart-reference')
      stroke(0, y, width, y)
      if (full) {
        context.fillStyle = context.strokeStyle
        context.fillText(line.label, 6, y - 3)
      }
    }
    context.textBaseline = 'middle'
    context.setLineDash([])
    // Stack nearby tags so overlapping zones or repeated prices remain legible.
    const gap = Math.min(17, (height - 18) / Math.max(1, tags.length - 1))
    let previous = 8 - gap
    tags.sort((a, b) => a.y - b.y).forEach((tag, index) => {
      const y = Math.max(previous + gap, Math.min(tag.y, height - 10 - (tags.length - 1 - index) * gap))
      previous = y
      const tagWidth = Math.min(width - 8, context.measureText(tag.label).width + 12)
      if (tagWidth <= 12) return
      const x = width - tagWidth - 2
      context.fillStyle = tag.fill
      context.beginPath()
      context.roundRect(x, y - 7, tagWidth, 14, 3)
      context.fill()
      context.fillStyle = tag.color
      context.fillText(tag.label, x + 6, y, tagWidth - 12)
    })
    context.restore()
  })
  const pane = { renderer: () => ({ draw }) }
  let update: (() => void) | undefined
  const primitive: ISeriesPrimitive = {
    paneViews: () => [pane],
    attached: params => { update = params.requestUpdate },
    detached: () => { update = undefined },
    autoscaleInfo: () => {
      const { bars, levels, full } = data()
      if (full || !bars.length) return null
      const first = bars[0].closeAt
      const last = bars[bars.length - 1].closeAt
      const prices = levels.flatMap(level => (level.kind === 'trendline' ? [first, last] : [last]).flatMap(at => {
        const bounds = boundsAt(level, at)
        return bounds ? [bounds.low, bounds.high] : []
      }))
      return prices.length ? { priceRange: { minValue: Math.min(...prices), maxValue: Math.max(...prices) } } : null
    },
  }
  return { primitive, redraw: () => update?.() }
}

const dateFormat = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' })
const timeFormat = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

export const CandleChart = memo(function CandleChart({ bars = noBars, levels, lines = noLines, full = false, symbol, change }: {
  bars?: readonly Candle[]; levels: readonly SavedLevel[]; lines?: readonly ReferenceLine[]; full?: boolean; symbol: string; change?: number
}) {
  const host = useRef<HTMLDivElement>(null)
  const instance = useRef<{ series: Series; chart: IChartApi; lastData: readonly Candle[] | null; redraw: () => void; applyTheme: () => void } | null>(null)
  const drawing = useRef<DrawData>({ bars: noBars, levels: [], lines: noLines, full })
  const chartTone = useRef(marketTone(change))
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (!host.current) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVisible(true); observer.disconnect() }
    })
    observer.observe(host.current)
    return () => observer.disconnect()
  }, [])

  const canMount = visible && bars.length > 0
  useEffect(() => {
    if (!canMount || !host.current) return
    const element = host.current
    let css = getComputedStyle(element)
    const color = (token: string) => css.getPropertyValue(token).trim()
    const chart = createChart(element, {
      autoSize: true,
      handleScroll: full, handleScale: full, crosshair: { vertLine: { visible: full }, horzLine: { visible: full } },
      rightPriceScale: { visible: full, borderVisible: false, scaleMargins: { top: .14, bottom: .16 } },
      timeScale: {
        visible: full, borderVisible: false, rightOffset: full ? 0 : 10, timeVisible: true, secondsVisible: false,
        tickMarkFormatter: (t: Time, type: TickMarkType) => typeof t === 'number' ? (type >= 3 ? timeFormat : dateFormat).format(t * 1000) : null,
      },
      localization: { timeFormatter: (t: Time) => typeof t === 'number' ? dateFormat.format(t * 1000) + ' ' + timeFormat.format(t * 1000) + ' IST' : String(t) },
      layout: { fontSize: full ? 12 : 10, fontFamily: 'Inter, sans-serif', attributionLogo: true },
    })
    const series = full ? chart.addSeries(CandlestickSeries, {
      borderVisible: false, priceLineVisible: false, lastValueVisible: true,
    }) : chart.addSeries(AreaSeries, {
      lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false,
    })
    const { primitive, redraw } = drawingPrimitive(chart, series, () => drawing.current, color)
    series.attachPrimitive(primitive)
    function applyTheme() {
      css = getComputedStyle(element)
      chart.applyOptions({
        layout: { background: { type: ColorType.Solid, color: color('--card') }, textColor: color('--muted') },
        grid: { vertLines: { visible: false }, horzLines: { visible: full, color: color('--line') } },
      })
      if (full) series.applyOptions({
        upColor: color('--up'), downColor: color('--down'), wickUpColor: color('--up'), wickDownColor: color('--down'),
      })
      else {
        const tone = chartTone.current === 'down' ? '--down' : '--up'
        const fill = color(tone + '-bg')
        series.applyOptions({ lineColor: color(tone), topColor: fill, bottomColor: fill })
      }
    }
    instance.current = { series, chart, lastData: null, redraw, applyTheme }
    applyTheme()
    const theme = new MutationObserver(applyTheme)
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      instance.current = null
      theme.disconnect()
      chart.remove()
    }
  }, [canMount, full])

  useEffect(() => {
    const current = instance.current
    if (!current) return
    drawing.current = { bars, levels, lines, full }
    const tone = marketTone(change)
    if (chartTone.current !== tone) {
      chartTone.current = tone
      current.applyTheme()
    }
    if (!current.lastData || JSON.stringify(current.lastData) !== JSON.stringify(bars)) {
      const resetView = !current.lastData || current.lastData[0]?.timeframe !== bars[0]?.timeframe
      current.series.setData(bars.map(bar => ({
        time: timestamp(bar.closeAt), open: bar.open, high: bar.high, low: bar.low, close: bar.close, value: bar.close,
      })))
      current.lastData = bars
      if (resetView || !full) current.chart.timeScale().fitContent()
    } else current.redraw()
  }, [bars, levels, lines, change, full, canMount])

  return <div className="chart-area" ref={host} aria-label={symbol + (full ? ' candlestick chart' : ' price chart')}
    data-chart-mounted={canMount ? 'true' : undefined}>
    {!canMount && <div className="chart-placeholder">{bars.length ? 'Chart preview' : 'Waiting for candles'}</div>}
  </div>
})
