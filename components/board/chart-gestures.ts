import type { IChartApi, ISeriesApi } from 'lightweight-charts'
import { boundsAt, positive } from '../../lib/core'
import type { Candle } from '../../lib/providers/types'
import type { SavedLevel } from '../../lib/workspace/model'

export type ChartPoint = { x: number; y: number; at: number; price: number }
export type ChartInteraction = {
  enabled: boolean
  drawing: boolean
  pick: (point: ChartPoint) => void
  move: (level: SavedLevel) => void
}

function translate(level: SavedLevel, delta: number) {
  const moved = { ...level, low: level.low + delta, high: level.high + delta }
  if (level.kind === 'trendline' && level.p1 !== undefined && level.p2 !== undefined) {
    moved.p1 = level.p1 + delta
    moved.p2 = level.p2 + delta
  }
  return positive(moved.low) && positive(moved.high) ? moved : null
}

export function bindChartGestures({ chart, pane, series, bars, levels, interaction, preview }: {
  chart: IChartApi
  pane: HTMLElement
  series: ISeriesApi<'Candlestick'> | ISeriesApi<'Area'>
  bars: () => readonly Candle[]
  levels: () => readonly SavedLevel[]
  interaction: () => ChartInteraction | undefined
  preview: (level: SavedLevel | null) => void
}) {
  type Press = { id: number; origin: ChartPoint; level?: SavedLevel; moved: boolean }
  let press: Press | null = null
  let startX = 0
  let startY = 0
  pane.dataset.chartPlot = ''

  function point(event: PointerEvent, clampY = false): ChartPoint | null {
    const box = pane.getBoundingClientRect()
    const x = event.clientX - box.left
    const offset = event.clientY - box.top
    if (x < 0 || x >= chart.timeScale().width() || (!clampY && (offset < 0 || offset >= box.height))) return null
    const y = Math.min(box.height - 1, Math.max(0, offset))
    const logical = chart.timeScale().coordinateToLogical(x)
    const latest = bars()
    const at = logical === null ? undefined : latest[Math.min(latest.length - 1, Math.max(0, Math.round(logical)))]?.closeAt
    const price = series.coordinateToPrice(y)
    return at !== undefined && price !== null && positive(price) ? { x, y, at, price } : null
  }

  function hit(position: ChartPoint) {
    let best: SavedLevel | undefined
    let distance = 8
    for (const level of levels()) {
      const bounds = boundsAt(level, position.at)
      if (!bounds) continue
      for (const edge of [bounds.low, bounds.high]) {
        const y = series.priceToCoordinate(edge)
        if (y === null) continue
        const gap = Math.abs(position.y - y)
        if (gap < distance) { best = level; distance = gap }
      }
    }
    return best
  }

  function down(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0 || !interaction()?.enabled ||
      (event.target instanceof Element && event.target.closest('a,button'))) return
    const origin = point(event)
    if (!origin) return
    const level = interaction()?.drawing ? undefined : hit(origin)
    startX = event.clientX
    startY = event.clientY
    press = { id: event.pointerId, origin, level, moved: false }
    if (level) {
      chart.applyOptions({ handleScroll: false })
      pane.setPointerCapture(event.pointerId)
      pane.style.cursor = 'ns-resize'
    }
  }

  function move(event: PointerEvent) {
    if (!press) {
      const hover = point(event)
      pane.style.cursor = interaction()?.enabled && !interaction()?.drawing && hover && hit(hover) ? 'ns-resize' : ''
      return
    }
    if (press.id !== event.pointerId) return
    if (Math.hypot(event.clientX - startX, event.clientY - startY) > 4) press.moved = true
    if (press.level && press.moved) {
      const current = point(event, true)
      preview(current ? translate(press.level, current.price - press.origin.price) : null)
    }
  }

  function clear() {
    if (press?.level) {
      if (pane.hasPointerCapture(press.id)) pane.releasePointerCapture(press.id)
      chart.applyOptions({ handleScroll: true })
      preview(null)
      pane.style.cursor = ''
    }
    press = null
  }

  function up(event: PointerEvent) {
    if (!press || event.pointerId !== press.id) return
    const { level, origin, moved } = press
    const current = point(event)
    clear()
    const callbacks = interaction()
    if (!current || !callbacks?.enabled) return
    if (!moved && Math.hypot(event.clientX - startX, event.clientY - startY) <= 4) callbacks.pick(current)
    else if (level) {
      const movedLevel = translate(level, current.price - origin.price)
      if (movedLevel && movedLevel.low !== level.low) callbacks.move(movedLevel)
    }
  }

  function cancel(event: PointerEvent) { if (press?.id === event.pointerId) clear() }
  function escape(event: KeyboardEvent) { if (event.key === 'Escape') clear() }

  pane.addEventListener('pointerdown', down, true)
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', cancel)
  window.addEventListener('keydown', escape)
  window.addEventListener('blur', clear)
  return () => {
    clear()
    delete pane.dataset.chartPlot
    pane.removeEventListener('pointerdown', down, true)
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', cancel)
    window.removeEventListener('keydown', escape)
    window.removeEventListener('blur', clear)
  }
}
