import {
  LineStyle, type IChartApi, type IPriceLine, type IPrimitivePaneRenderer, type ISeriesApi, type ISeriesPrimitive,
  type PriceLineOptions, type UTCTimestamp,
} from 'lightweight-charts'
import { boundsAt } from '../../lib/core'
import type { Touch } from '../../lib/core/backtest'
import type { Candle } from '../../lib/providers/types'
import type { ReferenceLine } from '../../lib/workspace/board'
import type { SavedLevel } from '../../lib/workspace/model'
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
}

const primary = (label: string) => label === 'S1' || label === 'R1'

export function levelLines(series: Series, color: Color) {
  const handles = new Map<string, IPriceLine>()
  return (data: DrawData, preview: SavedLevel | null) => {
    const at = data.bars.at(-1)?.closeAt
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
      if (!b) continue
      const tone = color(b.role === 'support' ? '--chart-up' : '--chart-down')
      const lineStyle = primary(level.label) ? LineStyle.Solid : LineStyle.Dashed
      put(level.id, { price: b.low, title: level.label, color: tone, axisLabelVisible: true,
        axisLabelTextColor: color('--chart-bg'), lineStyle, lineVisible: level.kind !== 'trendline' })
      if (b.high !== b.low) put(level.id + ':high', { price: b.high, color: tone, axisLabelVisible: false, lineStyle })
    }
    for (const line of data.lines) {
      put('reference:' + line.label, { price: line.price, color: color('--chart-reference'), title: line.label,
        axisLabelColor: color('--chart-axis'), axisLabelTextColor: color('--chart-text'), lineStyle: LineStyle.Dotted, axisLabelVisible: true })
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

export function chartPrimitive(chart: IChartApi, series: Series, data: () => DrawData, color: Color, preview: () => SavedLevel | null) {
  const drawBands: IPrimitivePaneRenderer['draw'] = target => target.useMediaCoordinateSpace(({ context, mediaSize }) => {
    const { bars, levels } = data()
    const at = bars.at(-1)?.closeAt
    if (at === undefined) return
    for (const saved of levels) {
      const edit = preview()
      const b = boundsAt(edit?.id === saved.id ? edit : saved, at)
      if (!b || b.low === b.high) continue
      const top = series.priceToCoordinate(b.high)
      const bottom = series.priceToCoordinate(b.low)
      if (top === null || bottom === null) continue
      context.fillStyle = color(b.role === 'support' ? '--chart-support-zone' : '--chart-resistance-zone')
      context.fillRect(0, top, mediaSize.width, bottom - top)
    }
  })
  const drawMarks: IPrimitivePaneRenderer['draw'] = target => target.useMediaCoordinateSpace(({ context, mediaSize }) => {
    const { bars, levels, anchor, touches } = data()
    const range = chart.timeScale().getVisibleLogicalRange()
    if (!range || !bars.length) return
    const first = Math.max(0, Math.floor(range.from) - 1)
    const last = Math.min(bars.length - 1, Math.ceil(range.to) + 1)
    const edit = preview()
    context.save()
    context.lineWidth = 1
    for (const saved of levels) {
      const level = edit?.id === saved.id ? edit : saved
      if (level.kind !== 'trendline') continue
      const tone = color(level.trend_role === 'support' ? '--chart-up' : '--chart-down')
      context.strokeStyle = tone
      context.setLineDash(primary(level.label) ? [] : [4, 4])
      context.beginPath()
      let drawing = false
      for (let index = first; index <= last; index++) {
        const at = bars[index].closeAt
        const b = boundsAt(level, at)
        const x = chart.timeScale().timeToCoordinate(timestamp(at))
        const y = b && series.priceToCoordinate(b.low)
        if (x === null || y === null) { drawing = false; continue }
        if (drawing) context.lineTo(x, y)
        else { context.moveTo(x, y); drawing = true }
      }
      context.stroke()
      context.setLineDash([])
      if (level.t1 !== undefined && level.p1 !== undefined) mark(level.t1, level.p1, tone, 3)
      if (level.t2 !== undefined && level.p2 !== undefined) mark(level.t2, level.p2, tone, 3)
    }
    const earliest = bars[first]?.closeAt
    const latest = bars[last]?.closeAt
    for (const touch of touches) {
      if (touch.at >= earliest && touch.at <= latest) mark(touch.at, touch.price, color('--chart-up'), 4)
    }
    if (anchor) mark(anchor.at, anchor.price, color('--chart-up'), 5)
    context.restore()

    function mark(at: number, price: number, fill: string, radius: number) {
      const x = chart.timeScale().timeToCoordinate(timestamp(at))
      const y = series.priceToCoordinate(price)
      if (x === null || y === null || x < 0 || x > mediaSize.width || y < 0 || y > mediaSize.height) return
      context.beginPath()
      context.arc(x, y, radius, 0, Math.PI * 2)
      context.fillStyle = fill
      context.strokeStyle = color('--chart-bg')
      context.fill()
      context.stroke()
    }
  })
  let update: (() => void) | undefined
  const primitive: ISeriesPrimitive = {
    paneViews: () => [
      { zOrder: () => 'bottom', renderer: () => ({ draw: drawBands }) },
      { renderer: () => ({ draw: drawMarks }) },
    ],
    attached: params => { update = params.requestUpdate },
    detached: () => { update = undefined },
    autoscaleInfo: (start, end) => {
      const { bars, levels, lines, price } = data()
      if (!bars.length) return null
      const at = (index: number) => bars[Math.max(0, Math.min(bars.length - 1, index))].closeAt
      const first = at(Math.floor(start))
      const last = at(Math.ceil(end))
      const prices = levels.flatMap(level => (level.kind === 'trendline' ? [first, last] : [last]).flatMap(time => {
        const b = boundsAt(level, time)
        return b ? [b.low, b.high] : []
      }))
      prices.push(...lines.map(line => line.price))
      if (price !== undefined) prices.push(price)
      return prices.length ? { priceRange: { minValue: Math.min(...prices), maxValue: Math.max(...prices) } } : null
    },
  }
  return { primitive, redraw: () => update?.() }
}
