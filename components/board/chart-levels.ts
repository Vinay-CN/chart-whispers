import {
  LineStyle, type IChartApi, type IPriceLine, type IPrimitivePaneRenderer, type ISeriesApi, type ISeriesPrimitive,
  type PriceLineOptions, type UTCTimestamp,
} from 'lightweight-charts'
import { boundsAt } from '../../lib/core'
import type { Touch } from '../../lib/core/backtest'
import type { Candle } from '../../lib/providers/types'
import type { ReferenceLine } from '../../lib/workspace/board'
import type { SavedLevel } from '../../lib/workspace/model'
import { levelViews, offscreenSide } from '../../lib/workspace/chart-price-range'
import { formatPrice } from '../market-format'
import type { ChartPoint } from './chart-gestures'

export type Color = (token: string) => string
type Series = ISeriesApi<'Candlestick'>
export const timestamp = (at: number) => Math.floor(at / 1000) as UTCTimestamp

export type DrawData = {
  bars: readonly Candle[]
  levels: readonly SavedLevel[]
  lines: readonly ReferenceLine[]
  touches: readonly Touch[]
  anchor?: ChartPoint | null
  price?: number
  quoteAt?: number
  historical?: boolean
  hoveredLevel?: string
}

const primary = (label: string) => label === 'S1' || label === 'R1'

export type EdgeLevel = { id: string; side: 'top' | 'bottom' }
export const levelPercent = (gap: number | null) => gap === null ? '—' : gap.toFixed(2) + '%'
export const levelBoundsText = ({ low, high }: { low: number; high: number }) =>
  low === high ? formatPrice(low) : formatPrice(low) + '–' + formatPrice(high)
export const levelQuote = (data: DrawData) => data.price ?? (data.historical ? data.bars.at(-1)?.close : undefined)

export function levelLines(series: Series, color: Color, full: boolean) {
  const handles = new Map<string, IPriceLine>()
  return (data: DrawData, preview: SavedLevel | null) => {
    const at = data.quoteAt ?? data.bars.at(-1)?.closeAt
    if (at === undefined) return
    const used = new Set<string>()
    function put(id: string, options: Partial<PriceLineOptions> & { price: number }) {
      used.add(id)
      const line = handles.get(id)
      if (!line) handles.set(id, series.createPriceLine({ id, lineWidth: 1, ...options }))
      else {
        const current = line.options()
        if (Object.entries(options).some(([key, value]) => current[key as keyof PriceLineOptions] !== value)) line.applyOptions(options)
      }
    }
    for (const saved of data.levels) {
      const level = preview?.id === saved.id ? preview : saved
      const b = boundsAt(level, at)
      if (!b || !level.active) continue
      const tone = color(b.role === 'support' ? '--chart-up' : '--chart-down')
      put(level.id, { price: b.low, title: level.label, color: tone, axisLabelVisible: true,
        axisLabelTextColor: color('--chart-bg'), lineVisible: false })
    }
    for (const line of data.lines) {
      put('reference:' + line.label, { price: line.price, color: color('--chart-reference'), title: line.label,
        axisLabelColor: color('--chart-axis'), axisLabelTextColor: color('--chart-text'), lineStyle: LineStyle.Dotted,
        axisLabelVisible: full && data.lines.length <= 6 })
    }
    const last = data.bars.at(-1)!
    put('price', { price: data.price ?? last.close, title: data.price === undefined ? 'Close' : '',
      color: color((data.price ?? last.close) >= last.open ? '--chart-up' : '--chart-down'),
      lineStyle: LineStyle.Dotted, axisLabelVisible: true, axisLabelTextColor: color('--chart-bg') })
    for (const [id, handle] of handles) {
      if (used.has(id)) continue
      series.removePriceLine(handle)
      handles.delete(id)
    }
  }
}

export function chartPrimitive(chart: IChartApi, series: Series, data: () => DrawData, color: Color,
  preview: () => SavedLevel | null, full: boolean, onEdges: (edges: EdgeLevel[]) => void) {
  const levelColor = (role: string) => color(role === 'support' ? '--chart-up' : '--chart-down')
  const drawBands: IPrimitivePaneRenderer['draw'] = target => target.useMediaCoordinateSpace(({ context, mediaSize }) => {
    const { bars, levels } = data()
    const at = bars.at(-1)?.closeAt
    if (at === undefined) return
    const edit = preview()
    for (const saved of levels) {
      if (!saved.active) continue
      const b = boundsAt(edit?.id === saved.id ? edit : saved, at)
      if (!b || b.low === b.high) continue
      const top = series.priceToCoordinate(b.high)
      const bottom = series.priceToCoordinate(b.low)
      if (top === null || bottom === null) continue
      context.fillStyle = color(b.role === 'support' ? '--chart-support-zone' : '--chart-resistance-zone')
      context.fillRect(0, top, mediaSize.width, bottom - top)
    }
  })
  const drawLevels: IPrimitivePaneRenderer['draw'] = target => target.useMediaCoordinateSpace(({ context, mediaSize }) => {
    const current = data()
    const { bars, levels, anchor, touches } = current
    const scale = chart.timeScale()
    const range = scale.getVisibleLogicalRange()
    const latestBar = bars.at(-1)
    if (!range || !latestBar) return
    const first = Math.max(0, Math.floor(range.from) - 1)
    const last = Math.min(bars.length - 1, Math.ceil(range.to) + 1)
    const at = current.quoteAt ?? latestBar.closeAt
    const edit = preview()
    const { views, nearest } = levelViews(edit ? levels.map(level => level.id === edit.id ? edit : level) : levels, at, levelQuote(current))
    const pills: { text: string; y: number; tone: string; filled: boolean }[] = []
    const edges: EdgeLevel[] = []
    const top = series.coordinateToPrice(0)
    const bottom = series.coordinateToPrice(mediaSize.height - 1)
    context.save()
    for (const view of views) {
      const { level, id, role, gap } = view
      const tone = levelColor(role)
      const isNearest = nearest?.id === id
      const emphasized = isNearest || current.hoveredLevel === id
      const middle = (view.low + view.high) / 2
      let pillY = series.priceToCoordinate(middle)

      if (top !== null && bottom !== null && !edit) {
        const side = offscreenSide(view, { minValue: bottom, maxValue: top })
        if (side) edges.push({ id, side })
      }

      context.strokeStyle = tone
      context.setLineDash(primary(level.label) ? [] : [5, 4])
      if (level.kind === 'trendline') {
        context.beginPath()
        let drawing = false
        for (let index = first; index <= last; index++) {
          const time = bars[index].closeAt
          const b = boundsAt(level, time)
          const x = scale.timeToCoordinate(timestamp(time))
          const y = b && series.priceToCoordinate(b.low)
          if (x === null || y === null) { drawing = false; continue }
          if (drawing) context.lineTo(x, y)
          else context.moveTo(x, y)
          drawing = true
        }
        stroke(emphasized, false, level.label)
        const labelIndex = Math.max(0, Math.min(bars.length - 1, Math.round(scale.coordinateToLogical(9) ?? 0)))
        const left = boundsAt(level, bars[labelIndex].closeAt)
        pillY = left && series.priceToCoordinate(left.low)
        if (level.t1 !== undefined && level.p1 !== undefined) mark(level.t1, level.p1, tone, 3)
        if (level.t2 !== undefined && level.p2 !== undefined) mark(level.t2, level.p2, tone, 3)
      } else {
        const zone = view.low !== view.high
        if (zone) context.setLineDash([])
        for (const edge of zone ? [view.low, view.high] : [view.low]) {
          const y = series.priceToCoordinate(edge)
          if (y === null) continue
          context.beginPath()
          context.moveTo(0, y)
          context.lineTo(mediaSize.width, y)
          stroke(emphasized, zone, level.label)
        }
      }
      if (full && pillY !== null && pillY >= 0 && pillY <= mediaSize.height) {
        pills.push({ text: level.label + ' ' + levelBoundsText(view) + ' · ' + levelPercent(gap), y: pillY, tone, filled: isNearest })
      }
    }
    onEdges(edges)
    const earliest = bars[first]?.closeAt
    const latest = bars[last]?.closeAt
    for (const touch of touches) {
      if (touch.at >= earliest && touch.at <= latest) mark(touch.at, touch.price, color('--chart-up'), 4)
    }
    if (anchor) mark(anchor.at, anchor.price, color('--chart-up'), 5)
    drawPills()
    context.restore()

    function stroke(emphasized: boolean, zone: boolean, label: string) {
      if (emphasized) {
        context.globalAlpha = .2
        context.lineWidth = 6
        context.stroke()
        context.globalAlpha = 1
      }
      context.lineWidth = zone ? 1 : !full ? 1.5 : emphasized ? 2.5 : primary(label) ? 2 : 1.5
      context.stroke()
    }

    function drawPills() {
      if (!pills.length) return
      context.setLineDash([])
      context.textBaseline = 'middle'
      context.font = '650 11px Inter, sans-serif'
      const min = 13
      const max = Math.max(min, mediaSize.height - 13)
      const step = Math.min(22, (max - min) / Math.max(1, pills.length - 1))
      let prior = min - step
      pills.sort((a, b) => a.y - b.y).forEach((pill, index) => {
        const y = Math.max(prior + step, Math.min(pill.y, max - (pills.length - 1 - index) * step))
        prior = y
        const width = Math.min(mediaSize.width - 22, context.measureText(pill.text).width + 14)
        if (width <= 20) return
        context.lineWidth = 1
        context.strokeStyle = pill.tone
        if (Math.abs(y - pill.y) > 1) {
          context.beginPath()
          context.moveTo(2, pill.y)
          context.lineTo(9, y)
          context.stroke()
        }
        context.beginPath()
        context.roundRect(9, y - 9, width, 18, 8)
        context.fillStyle = pill.filled ? pill.tone : color('--chart-bg')
        context.fill()
        context.stroke()
        context.fillStyle = pill.filled ? color('--chart-bg') : pill.tone
        context.fillText(pill.text, 16, y, width - 14)
      })
    }

    function mark(at: number, price: number, fill: string, radius: number) {
      const x = scale.timeToCoordinate(timestamp(at))
      const y = series.priceToCoordinate(price)
      if (x === null || y === null || x < 0 || x > mediaSize.width || y < 0 || y > mediaSize.height) return
      context.beginPath()
      context.arc(x, y, radius, 0, Math.PI * 2)
      context.fillStyle = fill
      context.strokeStyle = color('--chart-bg')
      context.lineWidth = 1
      context.setLineDash([])
      context.fill()
      context.stroke()
    }
  })
  let update: (() => void) | undefined
  const primitive: ISeriesPrimitive = {
    paneViews: () => [
      { zOrder: () => 'bottom', renderer: () => ({ draw: drawBands }) },
      { zOrder: () => 'top', renderer: () => ({ draw: drawLevels }) },
    ],
    attached: params => { update = params.requestUpdate },
    detached: () => { update = undefined },
  }
  return { primitive, redraw: () => update?.() }
}
