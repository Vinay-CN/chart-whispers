'use client'

import { useEffect, useLayoutEffect, useId, useRef, useState, memo } from 'react'
import {
  AreaSeries, CandlestickSeries, HistogramSeries, ColorType, createChart, type IChartApi, type ISeriesApi, type ISeriesPrimitive,
  type IPrimitivePaneRenderer, type UTCTimestamp, type Time, type TickMarkType,
} from 'lightweight-charts'
import { boundsAt } from '../../lib/core'
import type { Touch } from '../../lib/core/backtest'
import type { Candle } from '../../lib/providers/types'
import type { SavedLevel } from '../../lib/workspace/model'
import type { ReferenceLine } from '../../lib/workspace/board'
import { bindChartGestures, type ChartInteraction, type ChartPoint } from './chart-gestures'
import { levelPrice } from '../level-ladder'
import { formatNumber, marketTone } from '../market-format'

const noBars: readonly Candle[] = []
const noTouches: readonly Touch[] = []
const noLines: readonly ReferenceLine[] = []
const timestamp = (at: number) => Math.floor(at / 1000) as UTCTimestamp
type Series = ISeriesApi<'Candlestick'> | ISeriesApi<'Area'>
type DrawData = { bars: readonly Candle[]; levels: readonly SavedLevel[]; lines: readonly ReferenceLine[]; full: boolean; touches: readonly Touch[]; anchor?: ChartPoint | null }

function drawingPrimitive(chart: IChartApi, series: Series, data: () => DrawData, color: (token: string) => string, preview: () => SavedLevel | null) {
  const draw: IPrimitivePaneRenderer['draw'] = target => target.useMediaCoordinateSpace(({ context, mediaSize }) => {
    const { bars, levels, lines, full, anchor, touches } = data()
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
    const moved = preview()
    for (const saved of levels) {
      const level = moved?.id === saved.id ? moved : saved
      const primary = level.label === 'S1' || level.label === 'R1'
      const start = level.kind === 'trendline' ? bars.find(bar => boundsAt(level, bar.closeAt))?.closeAt : first
      const b = start === undefined ? null : boundsAt(level, start)
      if (!b) continue
      const tone = palette[b.role]
      context.strokeStyle = tone.line
      context.globalAlpha = full && !primary ? .7 : 1
      context.setLineDash(full ? (primary ? [] : [2, 4]) : [4, 4])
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
        if (full) {
          // Time gaps take one bar on the X axis. Project each visible bar at its actual close time.
          context.beginPath()
          let drawing = false
          for (const bar of bars) {
            const x = chart.timeScale().timeToCoordinate(timestamp(bar.closeAt))
            if (x === null || x < -60 || x > width + 60) continue
            const bounds = boundsAt(level, bar.closeAt)
            if (!bounds) { drawing = false; continue }
            const y = series.priceToCoordinate(bounds.low)
            if (y === null) { drawing = false; continue }
            if (drawing) context.lineTo(x, y)
            else { context.moveTo(x, y); drawing = true }
            if (x <= width) { tagAt = y; price = formatNumber(bounds.low) }
          }
          context.stroke()
          context.fillStyle = tone.ink
          for (const [at, value] of [[level.t1, level.p1], [level.t2, level.p2]]) {
            if (at === undefined || value === undefined) continue
            const x = chart.timeScale().timeToCoordinate(timestamp(at))
            const y = series.priceToCoordinate(value)
            if (x === null || y === null) continue
            context.beginPath()
            context.arc(x, y, 3, 0, Math.PI * 2)
            context.fill()
          }
        } else {
          stroke(x1, low, x2, y2)
          tagAt = y2
          price = formatNumber(end.low)
        }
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
      if (tagAt >= 0 && tagAt <= height) tags.push({ label: level.label + ' ' + price,
        color: primary ? color('--accent-ink') : tone.ink, fill: primary ? tone.ink : tone.fill, y: tagAt })
      context.globalAlpha = 1
    }
    context.globalAlpha = 1
    if (touches.length) {
      context.fillStyle = color('--up')
      context.strokeStyle = color('--card')
      context.setLineDash([])
      for (const touch of touches) {
        const x = chart.timeScale().timeToCoordinate(timestamp(touch.at))
        const y = series.priceToCoordinate(touch.price)
        if (x === null || y === null || x < -5 || x > width + 5 || y < 0 || y > height) continue
        context.beginPath()
        context.arc(x, y, 4, 0, Math.PI * 2)
        context.fill()
        context.stroke()
      }
    }
    if (anchor) {
      const x = chart.timeScale().timeToCoordinate(timestamp(anchor.at))
      const y = series.priceToCoordinate(anchor.price)
      if (x !== null && y !== null) {
        context.fillStyle = color('--accent')
        context.beginPath()
        context.arc(x, y, 5, 0, Math.PI * 2)
        context.fill()
      }
    }
    context.setLineDash([5, 4])
    for (const line of lines) {
      const y = series.priceToCoordinate(line.price)
      if (y === null || y < 0 || y > height) continue
      context.strokeStyle = color(full ? '--chart-reference' : line.kind === 'oi' ? '--chart-oi' : line.kind === 'pivot' ? '--chart-pivot' : '--chart-reference')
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
    autoscaleInfo: (start, end) => {
      const { bars, levels, lines, full } = data()
      if (!bars.length) return null
      const at = (index: number) => bars[Math.max(0, Math.min(bars.length - 1, index))].closeAt
      const first = at(full ? Math.floor(start) : 0)
      const last = at(full ? Math.ceil(end) : bars.length - 1)
      const prices = levels.flatMap(level => (level.kind === 'trendline' ? [first, last] : [last]).flatMap(at => {
        const bounds = boundsAt(level, at)
        return bounds ? [bounds.low, bounds.high] : []
      }))
      if (full) prices.push(...lines.map(line => line.price))
      return prices.length ? { priceRange: { minValue: Math.min(...prices), maxValue: Math.max(...prices) } } : null
    },
  }
  return { primitive, redraw: () => update?.() }
}

const dateFormat = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' })
const timeFormat = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

export const CandleChart = memo(function CandleChart({ bars = noBars, levels, lines = noLines, full = false, symbol, change, interaction, anchor, touches = noTouches }: {
  bars?: readonly Candle[]; levels: readonly SavedLevel[]; lines?: readonly ReferenceLine[]; full?: boolean; symbol: string; change?: number; interaction?: ChartInteraction; anchor?: ChartPoint | null; touches?: readonly Touch[]
}) {
  const host = useRef<HTMLDivElement>(null)
  const description = useId()
  const instance = useRef<{ series: Series; volume?: ISeriesApi<'Histogram'>; volumeColor: (bar: Candle) => string; chart: IChartApi; lastData: readonly Candle[] | null; redraw: () => void; applyTheme: () => void } | null>(null)
  const drawing = useRef<DrawData>({ bars: noBars, levels: [], lines: noLines, full, touches: noTouches })
  const gesture = useRef(interaction)
  useLayoutEffect(() => { gesture.current = interaction }, [interaction])
  const dragPreview = useRef<SavedLevel | null>(null)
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
    const volume = full ? chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false,
    }, 1) : undefined
    if (volume) chart.panes()[0].setStretchFactor(4)
    const volumeColor = (bar: Candle) => color(bar.close >= bar.open ? '--up-bg' : '--down-bg')
    const { primitive, redraw } = drawingPrimitive(chart, series, () => drawing.current, color, () => dragPreview.current)
    series.attachPrimitive(primitive)
    function applyTheme() {
      css = getComputedStyle(element)
      chart.applyOptions({
        layout: { background: { type: ColorType.Solid, color: color('--card') }, textColor: color('--muted') },
        grid: { vertLines: { visible: false }, horzLines: { visible: full, color: color('--line') } },
      })
      if (full) {
        series.applyOptions({
          upColor: color('--up'), downColor: color('--down'), wickUpColor: color('--up'), wickDownColor: color('--down'),
        })
        volume?.setData(drawing.current.bars.map(bar => ({ time: timestamp(bar.closeAt), value: bar.volume, color: volumeColor(bar) })))
      }
      else {
        const tone = chartTone.current === 'down' ? '--down' : '--up'
        const fill = color(tone + '-bg')
        series.applyOptions({ lineColor: color(tone), topColor: fill, bottomColor: fill })
      }
    }
    let unbind: (() => void) | undefined
    const frame = full ? requestAnimationFrame(() => {
      const pane = chart.panes()[0].getHTMLElement()
      if (pane) unbind = bindChartGestures({
        chart, pane, series, bars: () => drawing.current.bars, levels: () => drawing.current.levels,
        interaction: () => gesture.current,
        preview: level => { dragPreview.current = level; redraw() },
      })
    }) : undefined
    instance.current = { series, volume, volumeColor, chart, lastData: null, redraw, applyTheme }
    applyTheme()
    const theme = new MutationObserver(applyTheme)
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame)
      unbind?.()
      instance.current = null
      theme.disconnect()
      chart.remove()
    }
  }, [canMount, full])

  useEffect(() => {
    const current = instance.current
    if (!current) return
    drawing.current = { bars, levels, lines, full, anchor, touches }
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
      current.volume?.setData(bars.map(bar => ({
        time: timestamp(bar.closeAt), value: bar.volume, color: current.volumeColor(bar),
      })))
      current.lastData = bars
      if (resetView || !full) current.chart.timeScale().fitContent()
    } else current.redraw()
  }, [bars, levels, lines, change, full, canMount, anchor, touches])

  const last = bars.at(-1)?.closeAt ?? 0
  return <div className="chart-area" ref={host} role="group" aria-label={symbol + (full ? ' candlestick chart' : ' price chart')}
    aria-describedby={levels.length ? description : undefined} data-chart-mounted={canMount ? 'true' : undefined}>
    {levels.length > 0 && <span id={description} className="sr-only">
      {'My levels: ' + levels.map(level => level.label + ' ' + levelPrice(level, last)).join('; ')}
    </span>}
    {!canMount && <div className="chart-placeholder">{bars.length ? 'Chart preview' : 'Waiting for candles'}</div>}
  </div>
})
