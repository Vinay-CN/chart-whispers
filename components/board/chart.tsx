'use client'

import { useEffect, useLayoutEffect, useId, useRef, useState, memo } from 'react'
import {
  CandlestickSeries, HistogramSeries, ColorType, CrosshairMode, LineStyle, createChart,
  type IChartApi, type ISeriesApi, type MouseEventParams, type Time, type TickMarkType,
} from 'lightweight-charts'
import type { Touch } from '../../lib/core/backtest'
import type { Candle } from '../../lib/providers/types'
import { timeframeLabel, type SavedLevel } from '../../lib/workspace/model'
import type { ReferenceLine } from '../../lib/workspace/board'
import { bindChartGestures, type ChartInteraction, type ChartPoint } from './chart-gestures'
import { chartPrimitive, levelLines, timestamp, type DrawData } from './chart-levels'
import { levelPrice } from '../level-ladder'

const noBars: readonly Candle[] = []
const noTouches: readonly Touch[] = []
const noLines: readonly ReferenceLine[] = []
const dateFormat = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' })
const timeFormat = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const priceFormat = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const signedPrice = new Intl.NumberFormat('en-IN', { signDisplay: 'exceptZero', minimumFractionDigits: 2, maximumFractionDigits: 2 })
const signedPercent = new Intl.NumberFormat('en-IN', { signDisplay: 'exceptZero', style: 'percent', maximumFractionDigits: 2 })

function ChartLegend({ name, bar, prior }: { name: string; bar: Candle; prior?: Candle }) {
  const previous = prior?.close ?? bar.open
  const change = bar.close - previous
  return <div className="chart-legend" aria-label="Candle details" data-candle-time={bar.closeAt}>
    <span className="chart-legend-name">{name} · {timeframeLabel(bar.timeframe)} · NSE</span>
    <span className={'chart-legend-values ' + (change < 0 ? 'chart-down' : 'chart-up')}>
      <span>O <b>{priceFormat.format(bar.open)}</b></span>
      <span>H <b>{priceFormat.format(bar.high)}</b></span>
      <span>L <b>{priceFormat.format(bar.low)}</b></span>
      <span>C <b>{priceFormat.format(bar.close)}</b></span>
      <span>{signedPrice.format(change)} ({signedPercent.format(change / previous)})</span>
    </span>
  </div>
}

type Instance = {
  chart: IChartApi
  series: ISeriesApi<'Candlestick'>
  volume: ISeriesApi<'Histogram'>
  volumeColor: (bar: Candle) => string
  lastData: readonly Candle[] | null
  refresh: () => void
}

export const CandleChart = memo(function CandleChart({ bars = noBars, levels, lines = noLines, full = false, symbol, name,
  price, interaction, anchor, touches = noTouches }: {
  bars?: readonly Candle[]; levels: readonly SavedLevel[]; lines?: readonly ReferenceLine[]; full?: boolean; symbol: string
  name?: string; price?: number; interaction?: ChartInteraction; anchor?: ChartPoint | null; touches?: readonly Touch[]
}) {
  const host = useRef<HTMLDivElement>(null)
  const description = useId()
  const instance = useRef<Instance | null>(null)
  const drawing = useRef<DrawData>({ bars: noBars, levels: [], lines: noLines, touches: noTouches })
  const gesture = useRef(interaction)
  useLayoutEffect(() => { gesture.current = interaction }, [interaction])
  const dragPreview = useRef<SavedLevel | null>(null)
  const [visible, setVisible] = useState(false)
  const [hovered, setHovered] = useState<number | null>(null)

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
    const css = getComputedStyle(element)
    const color = (token: string) => css.getPropertyValue(token).trim()
    const border = color('--chart-axis')
    const crosshair = { style: LineStyle.Dashed, color: color('--chart-crosshair'), labelBackgroundColor: border }
    const chart = createChart(element, {
      autoSize: true,
      handleScroll: full ? true : { mouseWheel: false, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: {
        mouseWheel: full, pinch: true,
        axisDoubleClickReset: { price: true, time: true }, axisPressedMouseMove: { price: true, time: full },
      },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { ...crosshair, labelVisible: full }, horzLine: crosshair },
      rightPriceScale: { visible: true, borderColor: border, scaleMargins: { top: full ? .16 : .12, bottom: .11 },
        minimumWidth: full ? 72 : 59, tickMarkDensity: full ? 3 : 4 },
      timeScale: {
        visible: full, borderColor: border, rightOffset: full ? 3 : 1, timeVisible: true, secondsVisible: false,
        tickMarkFormatter: (time: Time, type: TickMarkType) => typeof time === 'number' ? (type >= 3 ? timeFormat : dateFormat).format(time * 1000) : null,
      },
      localization: { timeFormatter: (time: Time) => typeof time === 'number'
        ? dateFormat.format(time * 1000) + ' ' + timeFormat.format(time * 1000) + ' IST' : String(time) },
      layout: {
        background: { type: ColorType.Solid, color: color('--chart-bg') }, textColor: color('--chart-text'),
        fontSize: full ? 12 : 10, fontFamily: 'Inter, sans-serif', attributionLogo: true,
        panes: { separatorColor: border, separatorHoverColor: color('--chart-crosshair'), enableResize: full },
      },
      grid: { vertLines: { color: color('--chart-grid') }, horzLines: { color: color('--chart-grid') } },
    })
    const series = chart.addSeries(CandlestickSeries, {
      upColor: color('--chart-up'), downColor: color('--chart-down'),
      wickUpColor: color('--chart-up'), wickDownColor: color('--chart-down'),
      borderVisible: false, priceLineVisible: false, lastValueVisible: false,
    })
    const volume = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false,
    }, 1)
    chart.panes()[0].setStretchFactor(full ? 4.6 : 5.5)
    volume.priceScale().applyOptions({ scaleMargins: { top: .13, bottom: 0 }, ticksVisible: full })
    const volumeColor = (bar: Candle) => color(bar.close >= bar.open ? '--chart-volume-up' : '--chart-volume-down')
    const nativeLines = levelLines(series, color)
    const { primitive, redraw } = chartPrimitive(chart, series, () => drawing.current, color, () => dragPreview.current)
    series.attachPrimitive(primitive)

    const refresh = () => { nativeLines(drawing.current, dragPreview.current); redraw() }
    function crosshairMove(event: MouseEventParams) {
      const time = typeof event.time === 'number' ? event.time * 1000 : null
      setHovered(time)
    }
    if (full) chart.subscribeCrosshairMove(crosshairMove)
    let unbind: (() => void) | undefined
    const frame = full ? requestAnimationFrame(() => {
      const pane = chart.panes()[0].getHTMLElement()
      if (pane) unbind = bindChartGestures({
        chart, pane, series, bars: () => drawing.current.bars, levels: () => drawing.current.levels,
        interaction: () => gesture.current,
        preview: level => { dragPreview.current = level; refresh() },
      })
    }) : undefined
    instance.current = { chart, series, volume, volumeColor, lastData: null, refresh }
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame)
      unbind?.()
      if (full) chart.unsubscribeCrosshairMove(crosshairMove)
      instance.current = null
      chart.remove()
    }
  }, [canMount, full])

  useEffect(() => {
    const current = instance.current
    if (!current) return
    drawing.current = { bars, levels, lines, anchor, touches, price }
    if (current.lastData !== bars && JSON.stringify(current.lastData) !== JSON.stringify(bars)) {
      const resetView = !current.lastData || current.lastData[0]?.timeframe !== bars[0]?.timeframe
      current.series.setData(bars.map(bar => ({
        time: timestamp(bar.closeAt), open: bar.open, high: bar.high, low: bar.low, close: bar.close,
      })))
      current.volume.setData(bars.map(bar => ({
        time: timestamp(bar.closeAt), value: bar.volume, color: current.volumeColor(bar),
      })))
      if (resetView) current.chart.timeScale().fitContent()
    }
    current.lastData = bars
    current.refresh()
  }, [bars, levels, lines, canMount, anchor, touches, price])

  const last = bars.at(-1)?.closeAt ?? 0
  const hoveredIndex = hovered === null ? -1 : bars.findIndex(bar => bar.closeAt === hovered)
  const displayIndex = hoveredIndex < 0 ? bars.length - 1 : hoveredIndex
  const displayBar = bars[displayIndex]
  return <div className="chart-area dark-chart" role="group" aria-label={symbol + (full ? ' candlestick chart' : ' price chart')}
    aria-describedby={levels.length ? description : undefined} data-chart-mounted={canMount ? 'true' : undefined}>
    <div className="chart-canvas" ref={host} />
    {canMount && full && displayBar && <ChartLegend name={name ?? symbol} bar={displayBar} prior={bars[displayIndex - 1]} />}
    {levels.length > 0 && <span id={description} className="sr-only">
      {'My levels: ' + levels.map(level => level.label + ' ' + levelPrice(level, last)).join('; ')}
    </span>}
    {!canMount && <div className="chart-placeholder">{bars.length ? 'Chart preview' : 'Waiting for candles'}</div>}
  </div>
})
