'use client'

import { useEffect, useLayoutEffect, useId, useRef, useState, memo, type MouseEvent } from 'react'
import { AnimatePresence } from 'motion/react-sync'
import { animate } from 'motion'
import { button as MotionBadge } from 'motion/react-m'
import {
  CandlestickSeries, HistogramSeries, ColorType, CrosshairMode, LineStyle, createChart,
  type AutoscaleInfo, type IChartApi, type ISeriesApi, type MouseEventParams, type Time, type TickMarkType,
} from 'lightweight-charts'
import type { SupabaseClient } from '@supabase/supabase-js'
import { boundsAt } from '../../lib/core'
import { fitPriceRange, levelViews } from '../../lib/workspace/chart-price-range'
import type { Touch } from '../../lib/core/backtest'
import type { Candle } from '../../lib/providers/types'
import { timeframeLabel, type SavedLevel } from '../../lib/workspace/model'
import type { ReferenceLine } from '../../lib/workspace/board'
import { bindChartGestures, type ChartInteraction, type ChartPoint } from './chart-gestures'
import { chartPrimitive, levelBoundsText, levelLines, levelPercent, levelQuote, timestamp, type DrawData, type EdgeLevel } from './chart-levels'
import { LevelTooltip, type LevelHistory } from './level-tooltip'
import { levelPrice } from '../level-ladder'
import { fadeTransition, useNoMotion } from '../ui-motion'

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
  volumeColor: (bar: Candle, focus: boolean) => string
  candleColors: (focus: boolean) => void
  focus: boolean | null
  lastData: readonly Candle[] | null
  refresh: () => void
}

export const CandleChart = memo(function CandleChart({ bars = noBars, levels, lines = noLines, full = false, symbol, name,
  price, quoteAt, interaction, anchor, touches = noTouches, database, history, primaryChart = false }: {
  bars?: readonly Candle[]; levels: readonly SavedLevel[]; lines?: readonly ReferenceLine[]; full?: boolean; symbol: string
  name?: string; price?: number; quoteAt?: number; interaction?: ChartInteraction; anchor?: ChartPoint | null; touches?: readonly Touch[]
  database?: SupabaseClient | null; history?: Record<string, LevelHistory>; primaryChart?: boolean
}) {
  const host = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const [focus, setFocus] = useState(true)
  const [hoveredLevel, setHoveredLevel] = useState<string>()
  const [edges, setEdges] = useState<EdgeLevel[]>([])
  const historical = history !== undefined
  const description = useId()
  const instance = useRef<Instance | null>(null)
  const drawing = useRef<DrawData>({ bars: noBars, levels: [], lines: noLines, touches: noTouches })
  const gesture = useRef(interaction)
  useLayoutEffect(() => { gesture.current = interaction }, [interaction])
  const reduced = useNoMotion()
  const immediate = useRef(reduced)
  useLayoutEffect(() => { immediate.current = reduced }, [reduced])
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

  useEffect(() => {
    if (!full) return
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        event.key.toLowerCase() !== 'f' || document.querySelector('dialog[open]') ||
        (event.target instanceof HTMLElement && event.target.closest('input,select,textarea,[contenteditable="true"],.chart-add-popover'))) return
      const active = document.activeElement?.closest('.dark-chart') ?? document.querySelector('.dark-chart:hover')
      if (active ? active !== root.current : !primaryChart && document.querySelectorAll('.dark-chart-full').length !== 1) return
      if (!instance.current) return
      event.preventDefault()
      instance.current.series.priceScale().setAutoScale(true)
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [full, primaryChart])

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
        axisDoubleClickReset: { price: true, time: true }, axisPressedMouseMove: { price: full, time: full },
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
      priceFormat: {
        type: 'custom', minMove: .01, formatter: priceFormat.format,
        // On short cards, reserve the right scale for our price tags and the last trade.
        tickmarksFormatter: (prices: readonly number[]) => full && element.clientWidth >= 450
          ? prices.map(priceFormat.format) : prices.map(() => ''),
      },
      autoscaleInfoProvider: (base: () => AutoscaleInfo | null) => {
        const candleFit = base()
        const data = drawing.current
        const last = data.bars.at(-1)?.closeAt
        if (last === undefined) return candleFit
        const span = chart.timeScale().getVisibleLogicalRange()
        const time = (index: number) => data.bars[Math.max(0, Math.min(data.bars.length - 1, index))].closeAt
        const times = span ? [time(Math.floor(span.from)), time(Math.ceil(span.to)), data.quoteAt ?? last] : [data.quoteAt ?? last]
        const priceRange = fitPriceRange(candleFit?.priceRange ?? null, data.levels, times,
          [...data.lines.map(line => line.price), data.price ?? data.bars.at(-1)!.close])
        return priceRange ? { ...candleFit, priceRange } : candleFit
      },
    })
    const volume = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false,
    }, 1)
    chart.panes()[0].setStretchFactor(full ? 4.6 : 5.5)
    volume.priceScale().applyOptions({ scaleMargins: { top: .13, bottom: 0 }, ticksVisible: full })
    const volumeColor = (bar: Candle, muted: boolean) =>
      color('--chart-volume-' + (bar.close >= bar.open ? 'up' : 'down') + (muted ? '-focus' : ''))
    function candleColors(muted: boolean) {
      const up = color(muted ? '--chart-up-focus' : '--chart-up')
      const down = color(muted ? '--chart-down-focus' : '--chart-down')
      series.applyOptions({ upColor: up, downColor: down, wickUpColor: up, wickDownColor: down })
    }
    const nativeLines = levelLines(series, color, full)
    let edgeFrame: number | undefined
    let previousEdges: string | undefined
    let pendingEdges: EdgeLevel[] = []
    const { primitive, redraw } = chartPrimitive(chart, series, () => drawing.current, color, () => dragPreview.current, full, next => {
      const key = next.map(({ id, side }) => id + side).join(',')
      if (key === previousEdges) return
      previousEdges = key
      pendingEdges = next
      if (edgeFrame === undefined) edgeFrame = requestAnimationFrame(() => {
        edgeFrame = undefined
        setEdges(pendingEdges)
      })
    })
    series.attachPrimitive(primitive)

    const refresh = () => { nativeLines(drawing.current, dragPreview.current); redraw() }
    let dragAnimation: ReturnType<typeof animate> | undefined
    function paintPreview(level: SavedLevel | null) {
      dragPreview.current = level
      refresh()
    }
    function preview(level: SavedLevel | null) {
      dragAnimation?.stop()
      if (!level || immediate.current) { paintPreview(level); return }
      const from = dragPreview.current ?? drawing.current.levels.find(entry => entry.id === level.id)
      if (!from || from.low === level.low) { paintPreview(level); return }
      // Shift all edges and anchors together. The gesture still saves the raw pointer target.
      dragAnimation = animate(from.low - level.low, 0, { duration: .065, ease: 'easeOut', onUpdate: delta => {
        if (immediate.current) { dragAnimation?.stop(); paintPreview(level); return }
        paintPreview({ ...level, low: level.low + delta, high: level.high + delta,
          p1: level.p1 === undefined ? undefined : level.p1 + delta, p2: level.p2 === undefined ? undefined : level.p2 + delta })
      } })
    }
    function crosshairMove(event: MouseEventParams) {
      const time = typeof event.time === 'number' ? event.time * 1000 : null
      if (full) setHovered(time)
      let hit: string | undefined
      let closest = 8
      if (event.point && event.paneIndex === 0 && !dragPreview.current && !gesture.current?.drawing) {
        const data = drawing.current
        const at = time ?? data.quoteAt ?? data.bars.at(-1)?.closeAt
        if (at !== undefined) for (const level of data.levels) {
          const bounds = level.active ? boundsAt(level, at) : null
          if (!bounds) continue
          for (const edge of [bounds.low, bounds.high]) {
            const y = series.priceToCoordinate(edge)
            const gap = y === null ? Infinity : Math.abs(event.point.y - y)
            if (gap < closest) { closest = gap; hit = level.id }
          }
        }
      }
      setHoveredLevel(hit)
    }
    chart.subscribeCrosshairMove(crosshairMove)
    let unbind: (() => void) | undefined
    const frame = full ? requestAnimationFrame(() => {
      const pane = chart.panes()[0].getHTMLElement()
      if (pane) unbind = bindChartGestures({
        chart, pane, series, bars: () => drawing.current.bars, levels: () => drawing.current.levels,
        interaction: () => gesture.current,
        preview,
      })
    }) : undefined
    instance.current = { chart, series, volume, volumeColor, candleColors, focus: null, lastData: null, refresh }
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame)
      dragAnimation?.stop()
      unbind?.()
      if (edgeFrame !== undefined) cancelAnimationFrame(edgeFrame)
      chart.unsubscribeCrosshairMove(crosshairMove)
      instance.current = null
      chart.remove()
    }
  }, [canMount, full])

  useEffect(() => {
    const current = instance.current
    if (!current) return
    const previous = drawing.current
    const geometryChanged = previous.levels !== levels || previous.lines !== lines ||
      previous.price !== price || previous.quoteAt !== quoteAt
    drawing.current = { bars, levels, lines, anchor, touches, price, quoteAt, historical, hoveredLevel }
    const dataChanged = current.lastData !== bars && JSON.stringify(current.lastData) !== JSON.stringify(bars)
    const muted = !full || focus
    const focusChanged = muted !== current.focus
    if (focusChanged) {
      current.candleColors(muted)
      current.focus = muted
    }
    if (dataChanged) {
      const resetView = !current.lastData || current.lastData[0]?.timeframe !== bars[0]?.timeframe
      current.series.setData(bars.map(bar => ({
        time: timestamp(bar.closeAt), open: bar.open, high: bar.high, low: bar.low, close: bar.close,
      })))
      if (resetView) {
        current.chart.timeScale().fitContent()
        current.series.priceScale().setAutoScale(true)
      }
    }
    if (dataChanged || focusChanged) current.volume.setData(bars.map(bar => ({
      time: timestamp(bar.closeAt), value: bar.volume, color: current.volumeColor(bar, muted),
    })))
    current.lastData = bars
    const scale = current.series.priceScale()
    if (geometryChanged && scale.options().autoScale) scale.setAutoScale(true)
    current.refresh()
  }, [bars, levels, lines, canMount, anchor, touches, price, quoteAt, historical, hoveredLevel, focus, full])

  function reveal(event: MouseEvent<HTMLButtonElement>) {
    const scale = instance.current?.series.priceScale()
    const range = scale?.getVisibleRange()
    if (!range || !scale) return
    const center = Number(event.currentTarget.dataset.price)
    const span = range.to - range.from
    const half = Math.min(center * .95, span / 2)
    scale.setVisibleRange({ from: center - half, to: center + half })
  }

  function resetFit() {
    instance.current?.series.priceScale().setAutoScale(true)
  }

  const last = bars.at(-1)?.closeAt ?? 0
  const hoveredIndex = hovered === null ? -1 : bars.findIndex(bar => bar.closeAt === hovered)
  const displayIndex = hoveredIndex < 0 ? bars.length - 1 : hoveredIndex
  const displayBar = bars[displayIndex]
  const { views } = levelViews(levels, quoteAt ?? last, levelQuote({ bars, levels, lines, touches, price, historical }))
  const inspected = views.find(view => view.id === hoveredLevel)
  return <div className={'chart-area dark-chart' + (full ? ' dark-chart-full' : '')} role="group"
    aria-label={symbol + (full ? ' candlestick chart' : ' price chart')}
    ref={root} tabIndex={0} onKeyDown={event => {
      if (!full && event.key.toLowerCase() === 'f' && !event.altKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault()
        resetFit()
      }
    }}
    aria-describedby={levels.length ? description : undefined} data-chart-mounted={canMount ? 'true' : undefined}>
    <div className="chart-canvas" ref={host} />
    {canMount && full && <div className="chart-level-controls">
      <button type="button" aria-keyshortcuts="F" onClick={resetFit}>Fit levels</button>
      <button type="button" aria-pressed={focus} onClick={() => setFocus(value => !value)}>Focus levels</button>
    </div>}
    {canMount && full && displayBar && <ChartLegend name={name ?? symbol} bar={displayBar} prior={bars[displayIndex - 1]} />}
    {canMount && (['top', 'bottom'] as const).map(side => {
      const hidden = edges.filter(edge => edge.side === side).flatMap(edge => views.find(view => view.id === edge.id) ?? [])
      const Badge = reduced ? 'button' : MotionBadge
      return <div key={side} className={'chart-edge chart-edge-' + side} role="group" aria-hidden={!hidden.length || undefined}
        aria-label={side === 'top' ? 'Levels above view' : 'Levels below view'}>
        <AnimatePresence>
          {hidden.map(view => <Badge type="button" key={view.id} data-role={view.role}
            data-price={side === 'top' ? view.low : view.high} onClick={reveal}
            {...(!reduced && { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: fadeTransition })}>
            {view.level.label} {levelBoundsText(view)} {side === 'top' ? '↑' : '↓'} {levelPercent(view.gap)}
          </Badge>)}
        </AnimatePresence>
      </div>
    })}
    {canMount && inspected && <LevelTooltip key={inspected.id} id={inspected.id} label={inspected.level.label}
      bounds={inspected} gap={inspected.gap} database={database} savedHistory={history?.[inspected.id]} historical={historical} />}
    {levels.length > 0 && <span id={description} className="sr-only">
      {'My levels: ' + levels.map(level => level.label + ' ' + levelPrice(level, last)).join('; ')}
    </span>}
    {!canMount && <div className="chart-placeholder">{bars.length ? 'Chart preview' : 'Waiting for candles'}</div>}
  </div>
})
