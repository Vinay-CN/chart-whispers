'use client'

import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { animate } from 'motion/mini'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Layout } from 'react-grid-layout'
import { levelSeries, filterRows, scanRows, statuses, type ScanRow } from '../../lib/workspace/scan'
import { type Instrument, type SavedLevel, timeframes } from '../../lib/workspace/model'
import {
  boardDefaults, chartLimit, layoutKey, presets, readFilters, referenceLines,
  type Board, type BoardFilters, type BoardLayouts, type Frame, type Overlays, type OiResult,
} from '../../lib/workspace/board'
import { ActiveFilters, FilterDrawer } from '../filter-drawer'
import { ExpiryBadge, formatChange, formatDistance, formatPrice, marketTone } from '../market-format'
import { UiIcon } from '../ui-icon'
import { FlashPrice, useNoMotion } from '../ui-motion'
import { useMarket } from '../use-market'
import { BoardGrid } from './board-grid'
import { CandleChart } from './chart'
import { useChartData } from './use-chart-data'
import { boundsAt } from '../../lib/core'
import type { Candle } from '../../lib/providers/types'

type Draft = { filters: BoardFilters; layout: BoardLayouts; name: string; active: string }
type Stored = { draft: Draft; boards: Board[] }

function restore(key: string, fallback: Stored, demo: boolean): Stored {
  try {
    const previous = JSON.parse(localStorage.getItem(key) ?? 'null') as Stored | null
    if (!previous?.draft) return fallback
    return {
      draft: { ...previous.draft, filters: readFilters(previous.draft.filters, fallback.draft.filters), layout: previous.draft.layout ?? {} },
      boards: demo && Array.isArray(previous.boards) ? previous.boards : fallback.boards,
    }
  } catch {
    return fallback
  }
}

function groupRows(rows: ScanRow[], group: boolean) {
  const map = new Map<string, ScanRow[]>()
  for (const row of rows) {
    const sector = group ? row.sector : ''
    const existing = map.get(sector)
    if (existing) existing.push(row)
    else map.set(sector, [row])
  }
  return map
}

function SectorHeatmap({ rows, selected, onSector }: {
  rows: ScanRow[]; selected: string[]; onSector: (sector: string) => void
}) {
  const active = groupRows(rows, true)
  const sectors = [...active].map(([sector, group]) => {
    const near = group.filter(row => row.result.filters.near_support || row.result.filters.near_resistance || row.result.filters.in_zone).length
    return { sector, near, active: group.length }
  }).sort((a, b) => b.near - a.near || b.active - a.active || a.sector.localeCompare(b.sector))
  if (!sectors.length) return null
  return <details className="panel heatmap" aria-label="Sector proximity heatmap">
    <summary>Sector proximity</summary>
    <small>Near levels / matching symbols</small>
    <div className="heat-tiles">{sectors.map(({ sector, near, active }) => <button key={sector}
      className="heat-tile" aria-pressed={selected.includes(sector)}
      style={{ '--heat': (active ? 10 + 45 * near / active : 0) + '%' } as React.CSSProperties}
      onClick={() => onSector(sector)}>
      <span>{sector}</span><strong>{near}/{active}</strong>
    </button>)}</div>
  </details>
}

export function OverlayControls({ overlays, onChange }: { overlays: Overlays; onChange: (value: Overlays) => void }) {
  return <fieldset className="overlay-controls actions">
    <legend>Reference levels</legend>
    {([['previousDay', 'PDH / PDL'], ['pivots', 'Pivots / CPR'], ['oi', 'Option OI']] as const).map(([key, name]) =>
      <label key={key} className="check"><input type="checkbox" checked={overlays[key]}
        onChange={e => onChange({ ...overlays, [key]: e.target.checked })} />{name}</label>)}
  </fieldset>
}

function Tile({ row, demo, filters, bars, daily, now, oi, oiError, database, calendar }: {
  row: ScanRow; demo: boolean; filters: BoardFilters; bars?: Candle[]; daily?: Candle[]
  now: number; oi?: OiResult; oiError: boolean; database: SupabaseClient | null
  calendar?: Parameters<typeof referenceLines>[4]
}) {
  const lines = useMemo(() => referenceLines(daily ?? [], now, filters.overlays, oi, calendar), [daily, now, filters.overlays, oi, calendar])
  const recent = useMemo(() => bars?.slice(-64), [bars])
  const nearest = row.level && boundsAt(row.level, row.quoteAt ?? now)
  const nearPrice = nearest ? (nearest.low === nearest.high ? formatPrice(nearest.low) :
    formatPrice(nearest.low) + '–' + formatPrice(nearest.high)) : ''
  const distance = formatDistance(row.distance, filters.mode)
  const url = (demo ? '/demo' : '') + '/chart/' + encodeURIComponent(row.symbol) + '?timeframe=' + filters.timeframe
  return <article className="board-tile panel" data-testid="watch-chart" data-symbol={row.symbol}>
    <header className="tile-heading">
      <Link href={url} prefetch={false} className="tile-market-link" aria-label={'Open ' + row.symbol + ' chart'}>
        <div className="tile-symbol"><span className="tile-link">{row.symbol}</span>
          <span className={'tile-status tile-status-' + (row.chip === 'Broke down' ? 'down' : row.chip === 'Approaching' ? 'approaching' : row.chip === 'Watching' ? 'watching' : 'up')}>{row.chip === 'Approaching' && row.level ? row.level.label + ' · ' + distance : row.chip}</span></div>
        <div className="tile-quote"><FlashPrice price={row.price} live={row.quoteAt !== undefined && row.chip !== 'Market closed'}>{formatPrice(row.price)}</FlashPrice>
          {row.change !== undefined && <span className={'market-' + marketTone(row.change)}>{formatChange(row.change)}</span>}</div>
      </Link>
      <span className="board-grip" aria-hidden="true" title="Drag chart">⠿</span>
    </header>
    <CandleChart symbol={row.symbol} bars={recent} levels={row.levels} lines={lines} price={row.price} quoteAt={row.quoteAt} database={database} />
    <footer className="tile-meta">
      <span className={'market-' + row.side}>{row.level ? row.level.label + ' ' + nearPrice + ' · ' + (row.distance ? distance + ' away' : 'At level') : 'Distance unavailable'}</span>
      <span>Lot {row.lot}{row.expiry && <> · <ExpiryBadge date={row.expiry} /></>}</span>
    </footer>
    {filters.overlays.oi && <small className="tile-footer">{oi?.status === 'ok' ?
      'OI · ' + oi.expiry + ' · ' + (demo ? 'Demo snapshot' : Math.max(0, Math.floor((now - oi.capturedAt) / 60_000)) + 'm old') :
      oi?.status === 'not_supported' ? 'OI not supported' : oi?.status === 'unavailable' || oiError ? 'OI unavailable' : 'Loading OI…'}</small>}
  </article>
}

export function WatchBoard({ levels, catalog, initialBoards, initialMode, threshold, demo, database, userId }: {
  levels: SavedLevel[]; catalog: Instrument[]; initialBoards: Board[]; initialMode: BoardFilters['mode']; threshold: number
  demo: boolean; database: SupabaseClient | null; userId?: string
}) {
  const key = 'chart-whispers:watch-board:v1:' + (demo ? 'demo' : userId)
  const defaultBoard = demo ? initialBoards.find(board => board.id === 'demo-morning') : undefined
  const [stored, setStored] = useState(() => restore(key, {
    boards: initialBoards,
    draft: { filters: { ...(defaultBoard?.filters ?? boardDefaults), mode: initialMode }, layout: {},
      name: defaultBoard?.name ?? '', active: defaultBoard?.id ?? '' },
  }, demo))
  const { draft, boards } = stored
  const { filters, layout } = draft
  const storedRef = useRef(stored)
  const [page, setPage] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const saveDialog = useRef<HTMLDialogElement>(null)
  const board = useRef<HTMLElement>(null)
  const reduced = useNoMotion()
  const filterKey = JSON.stringify([filters.status, [...filters.sectors].sort(), filters.limitEnabled && filters.max,
    filters.mode, filters.timeframe])
  const previousFilter = useRef(filterKey)
  useLayoutEffect(() => {
    const changed = previousFilter.current !== filterKey
    previousFilter.current = filterKey
    if (!changed || reduced || !board.current) return
    const cards = Array.from(board.current.querySelectorAll<HTMLElement>('.board-tile')).slice(0, 8)
    if (!cards.length) return
    const fade = animate(cards, { opacity: [.8, 1] }, { duration: .16, delay: index => index * .03, ease: 'easeOut' })
    return () => { fade.cancel(); cards.forEach(card => card.style.removeProperty('opacity')) }
  }, [filterKey, reduced])
  const { market, now, error } = useMarket(demo, levelSeries(levels))
  const rows = useMemo(() => scanRows(levels, catalog, market, now, filters.mode, threshold),
    [levels, catalog, market, now, filters.mode, threshold])
  const visible = filterRows(rows, filters)
  const grouped = groupRows(visible, filters.group)
  const ordered = [...grouped].sort(([a, first], [b, second]) =>
    second.length - first.length || a.localeCompare(b)).flatMap(([, group]) => group)
  const pageSize = filters.preset === 'free' ? chartLimit : presets[filters.preset] ** 2
  const pages = Math.max(1, Math.ceil(ordered.length / pageSize))
  const current = Math.min(page, pages - 1)
  const shown = ordered.slice(current * pageSize, (current + 1) * pageSize)
  const groups = groupRows(shown, filters.group)
  const bySymbol = new Map(shown.map(row => [row.symbol, row]))
  const details = useChartData(demo, shown.map(row => row.symbol), filters.timeframe, filters.overlays)
  const sectors = [...new Set(catalog.map(row => row.sector))].sort()

  function write(next: Stored) {
    storedRef.current = next
    setStored(next)
    try { localStorage.setItem(key, JSON.stringify({ draft: next.draft, boards: demo ? next.boards : [] })) }
    catch { setMessage('This browser could not save the local board draft.') }
  }

  function change(patch: Partial<Draft>) {
    const current = storedRef.current
    write({ ...current, draft: { ...current.draft, ...patch } })
  }

  function updateFilters(next: BoardFilters) {
    change({ filters: next })
    setPage(0)
  }

  function storeLayout(scope: string, items: Layout) {
    const current = storedRef.current.draft.layout
    const saved = Object.fromEntries(Object.entries(current).filter(([key]) => key !== scope).slice(-63))
    saved[scope] = items.map(({ i, x, y, w, h }) => ({ i, x, y, w, h }))
    change({ layout: saved })
  }

  async function saveBoard() {
    const snapshot = storedRef.current
    const name = snapshot.draft.name.trim()
    if (!name) { setMessage('Enter a board name.'); return }
    const existing = snapshot.boards.find(board => board.name === name)
    const board = { id: existing?.id ?? crypto.randomUUID(), name, filters: snapshot.draft.filters, layout: snapshot.draft.layout }
    setBusy(true)
    try {
      if (database && userId) {
        const row = { ...board, user_id: userId, updated_at: new Date().toISOString() }
        const query = existing ? database.from('boards').update(row).eq('id', existing.id) : database.from('boards').insert(row)
        const result = await query.select('id').single()
        if (result.error) throw new Error()
      }
      const latest = storedRef.current
      write({ boards: [...latest.boards.filter(other => other.id !== board.id), board].sort((a, b) => a.name.localeCompare(b.name)),
        draft: { ...latest.draft, active: board.id, name } })
      setMessage('Saved ' + name + '.')
      saveDialog.current?.close()
    } catch { setMessage('Could not save the board. Try again.') }
    finally { setBusy(false) }
  }

  function loadBoard(id: string) {
    const board = boards.find(board => board.id === id)
    if (!board) return
    change({ active: board.id, name: board.name, filters: readFilters(board.filters), layout: board.layout ?? {} })
    setPage(0)
    setMessage('Loaded ' + board.name + '.')
  }

  function renderTile(symbol: string) {
    return <Tile row={bySymbol.get(symbol)!} demo={demo} filters={filters} database={database} calendar={details.market?.calendar}
      bars={details.market?.candles[symbol + ':' + filters.timeframe]}
      daily={details.market?.candles[symbol + ':1D']} now={details.now || now} oi={details.oi[symbol]} oiError={details.oiError} />
  }

  const boardName = boards.find(board => board.id === draft.active)?.name ?? 'Watch Board'
  const filterCount = Number(!!filters.status) + filters.sectors.length + Number(filters.limitEnabled)
  const description = [filters.status ? statuses[filters.status] : 'All levels',
    filters.sectors.length ? filters.sectors.join(', ') : '', filters.limitEnabled ? 'Within ' + filters.max + (filters.mode === 'atr' ? ' ATR' : '%') : '',
    filters.timeframe, visible.length + ' symbols'].filter(Boolean).join(' · ')

  return <section ref={board} className="stack watch-board">
    <div className="board-toolbar">
      <div className="board-intro">
        <div className="board-name">
          <h1>{boardName}</h1><UiIcon name="chevron" />
          <select aria-label="Saved boards" value="" onChange={e => loadBoard(e.target.value)}>
            <option value="" disabled>{boardName}</option>
            {boards.map(board => <option value={board.id} key={board.id}>{board.name}</option>)}
          </select>
        </div>
        <p>{description}</p>
      </div>
      <div className="actions board-tools">
        <div className="board-layouts" role="group" aria-label="Layout">
          {([['2x2', '2×2'], ['3x3', '3×3'], ['4x4', '4×4'], ['free', 'Free']] as const).map(([preset, label]) =>
            <button type="button" key={preset} aria-pressed={filters.preset === preset}
              onClick={() => updateFilters({ ...filters, preset })}>{label}</button>)}
        </div>
        <FilterDrawer value={filters} count={filterCount} sectors={sectors} change={next => updateFilters({ ...filters, ...next })}>
          <label>Chart timeframe<select value={filters.timeframe} onChange={e => updateFilters({ ...filters, timeframe: e.target.value as Frame })}>
            {timeframes.map(tf => <option key={tf}>{tf}</option>)}</select></label>
          <label className="check"><input type="checkbox" checked={filters.group}
            onChange={e => updateFilters({ ...filters, group: e.target.checked })} />Group by sector</label>
          <OverlayControls overlays={filters.overlays} onChange={overlays => change({ filters: { ...filters, overlays } })} />
        </FilterDrawer>
        <button className="primary" onClick={() => { setMessage(''); saveDialog.current?.showModal() }}>Save board</button>
      </div>
    </div>
    <ActiveFilters value={filters} change={next => updateFilters({ ...filters, ...next })} />
    {pages > 1 && <nav className="actions board-pages" aria-label="Chart pages">
      <button disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button>
      <span>{current + 1} / {pages}</span>
      <button disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>Next</button>
    </nav>}
    <dialog ref={saveDialog} className="save-dialog panel" aria-label="Save board">
      <form className="stack" onSubmit={e => { e.preventDefault(); void saveBoard() }}>
        <label>Board name<input required maxLength={80} value={draft.name} onChange={e => change({ name: e.target.value })} /></label>
        <div className="actions"><button className="primary" disabled={busy}>Save</button>
          <button type="button" onClick={() => saveDialog.current?.close()}>Cancel</button></div>
        {message && <small role="status">{message}</small>}
      </form>
    </dialog>
    {message && <small role="status">{message}</small>}
    <SectorHeatmap rows={filterRows(rows, { ...filters, sectors: [] })} selected={filters.sectors} onSector={sector => updateFilters({
      ...filters, sectors: filters.sectors.length === 1 && filters.sectors[0] === sector ? [] : [sector],
    })} />
    {rows.length > 0 && (!market || error || market.degraded) &&
      <p role="status">{error || market?.degraded ? 'Some market data is unavailable.' : 'Loading market data…'}</p>}
    {details.error && <p role="status">Chart history is unavailable. Retrying…</p>}
    {!visible.length && <p className="panel">{rows.length ? 'No symbols match those filters.' : 'Add active levels to populate the board.'}</p>}
    {[...groups].map(([sector, group]) => {
      const symbols = group.map(row => row.symbol)
      const scope = layoutKey(filters.preset, symbols, filters.group ? sector : null)
      const grid = <BoardGrid key={scope} symbols={symbols} preset={filters.preset} saved={layout[scope]}
        save={items => storeLayout(scope, items)}>{renderTile}</BoardGrid>
      return filters.group ? <details open className="board-sector" key={sector}>
        <summary>{sector} <span>{grouped.get(sector)?.length}</span></summary>{grid}
      </details> : grid
    })}
  </section>
}
