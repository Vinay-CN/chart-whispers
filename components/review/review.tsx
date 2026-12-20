'use client'

import { useSearchParams } from 'next/navigation'
import dynamic from 'next/dynamic'
import { useEffect, useMemo, useState } from 'react'
import { sessionDate } from '../../lib/core'
import {
  exportReview, reviewChanges, reviewRows, type ReviewChange, type ReviewRow, type ReviewValues, type Slot,
} from '../../lib/core/review'
import type { Frame } from '../../lib/workspace/board'
import { demoTime } from '../../lib/workspace/market'
import { timeframes, type Instrument, type SavedLevel } from '../../lib/workspace/model'
import { ReviewGrid } from './grid'
import { ReviewPreview, type Preview } from './preview'
import { LevelTabs } from './tabs'

const SpeedReview = dynamic(() => import('./speed').then(module => module.SpeedReview))

export function Review({ levels, catalog, demo, persistReview }: {
  levels: SavedLevel[]; catalog: Instrument[]; demo: boolean; persistReview: (changes: ReviewChange[]) => Promise<void>
}) {
  const [frame, setFrame] = useState<Frame>('15m')
  const [now, setNow] = useState(() => demo ? demoTime : Date.now())
  useEffect(() => {
    if (demo) return
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [demo])
  const rows = useMemo(() => reviewRows(catalog, levels, frame, now), [catalog, levels, frame, now])
  const sectors = useMemo(() => [...new Set(catalog.map(item => item.sector))].sort(), [catalog])
  const [sector, setSector] = useState('')
  const [query, setQuery] = useState('')
  const [pending, setPending] = useState(false)
  const [speed, setSpeed] = useState('')
  const [draft, setDraft] = useState<{ rows: ReviewRow[]; edits: ReviewValues } | null>(null)
  const search = useSearchParams()
  const [preview, setPreview] = useState<Preview | null>(() =>
    search.get('paste') === '1' ? { rows } : null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const tracked = rows.filter(row => row.levels.length)
  const done = tracked.filter(row => row.status === 'reviewed').length
  const group = rows.filter(row => !sector || row.sector === sector)
  const queue = group.filter(row => row.status === 'pending')
  const shown = (pending ? queue : group).filter(row => (row.symbol + ' ' + row.name).toUpperCase().includes(query.toUpperCase().trim()))
  const current = shown.find(row => row.symbol === speed)
  const disabled = busy || !!draft

  function open(data: Preview) {
    if (busy) return
    setError('')
    setNotice('')
    if (draft && !data.edits) {
      setError('Check or discard the current edits before pasting a new sheet.')
      return
    }
    setPreview(data)
  }

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey) || event.altKey || event.defaultPrevented ||
        document.querySelector('dialog[open]') || current || (event.target instanceof HTMLElement &&
          event.target.closest('input,textarea,select,[contenteditable]'))) return
      event.preventDefault()
      open({ rows })
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  })

  async function save(changes: ReviewChange[]) {
    if (busy) return false
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await persistReview(changes)
      setDraft(null)
      setPreview(null)
      const count = new Set(changes.map(change => change.symbol)).size
      setNotice('Reviewed ' + count + (count === 1 ? ' symbol.' : ' symbols.'))
      return true
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save. Try again.')
      return false
    } finally { setBusy(false) }
  }

  function edit(symbol: string, slot: Slot, value: string) {
    const edits = draft?.edits ?? {}
    setDraft({ rows: draft?.rows ?? rows, edits: { ...edits, [symbol]: { ...edits[symbol], [slot]: value } } })
    setNotice('')
  }

  function download() {
    const url = URL.createObjectURL(new Blob([exportReview(rows)], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'review-' + frame + '-' + sessionDate(now) + '.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <section className="review-page stack">
    <LevelTabs demo={demo} review />
    <div className="review-head page-head">
      <div><h1>Daily review</h1><p>{sessionDate(now)} · {frame} · Active levels carry over until you change them.</p></div>
      <div className="review-progress">
        <strong>{done} / {tracked.length} reviewed</strong>
        <progress aria-label="Review progress" value={done} max={tracked.length || 1} />
      </div>
    </div>
    {notice && <p role="status" className="review-notice">{notice}</p>}
    {error && !preview && <p role="alert" className="review-error">{error}</p>}
    {current ? <SpeedReview key={current.symbol} row={current} {...{ demo, frame, busy, save }}
      exit={() => { setSpeed(''); setError('') }}
      next={() => setSpeed(shown[shown.indexOf(current) + 1]?.symbol ?? '')} />
      : <>
        <div className="actions review-tools">
          <label>Timeframe<select value={frame} disabled={disabled} onChange={event => {
            setFrame(event.target.value as Frame); setPending(false); setNotice('')
          }}>{timeframes.map(tf => <option key={tf}>{tf}</option>)}</select></label>
          <label>Sector<select value={sector} disabled={disabled} onChange={event => setSector(event.target.value)}>
            <option value="">All sectors</option>{sectors.map(name => <option key={name}>{name}</option>)}
          </select></label>
          <label>Search<input type="search" placeholder="Symbol or company" value={query} disabled={disabled}
            onChange={event => setQuery(event.target.value)} /></label>
          <button disabled={disabled} onClick={download}>Export CSV</button>
          <label className="button file">Import CSV<input type="file" aria-label="Import review CSV" accept=".csv,text/csv"
            disabled={disabled} onChange={async event => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (!file) return
              if (file.size > 1_000_000) { setError('Choose a sheet smaller than 1 MB.'); return }
              try { open({ rows, text: await file.text() }) } catch { setError('Could not read the CSV.') }
            }} /></label>
          <button className="primary" aria-keyshortcuts="Meta+K Control+K" disabled={disabled}
            onClick={() => open({ rows })}>Paste <kbd>⌘ / Ctrl K</kbd></button>
        </div>
        <div className="actions review-actions">
          <button aria-pressed={!pending} disabled={disabled} onClick={() => setPending(false)}>All {group.length}</button>
          <button aria-pressed={pending} disabled={disabled} onClick={() => setPending(true)}>Needs attention {queue.length}</button>
          {sector && <button disabled={disabled || !queue.length} onClick={() => open({
            rows: queue, edits: Object.fromEntries(queue.map(row => [row.symbol, {}])), sector,
          })}>Mark sector unchanged</button>}
          <button disabled={disabled || !shown.length} onClick={() => setSpeed(shown[0].symbol)}>Speed mode</button>
          {draft && <>
            <button onClick={() => { setDraft(null); setError('') }}>Discard edits</button>
            <button className="primary" onClick={() => open(draft)}>Check edits ({Object.keys(draft.edits).length})</button>
          </>}
        </div>
        {shown.length ? <ReviewGrid key={JSON.stringify([pending, sector, query, frame])} rows={shown}
          values={draft?.edits ?? {}} {...{ edit, disabled }} speed={setSpeed}
          paste={(text, origin) => open({ text, rows: shown, origin })}
          unchanged={row => void save(reviewChanges([row], { [row.symbol]: {} }))} />
          : <p className="panel">{pending && !queue.length ? 'No pending reviews for this selection.' : 'No matching symbols.'}</p>}
        <p className="muted">Select a symbol for speed mode. Paste a range into the grid or use Tab and Enter to move.
          {' '}Manage custom, duplicate and trendline levels in Saved levels.</p>
      </>}
    {preview && <ReviewPreview {...{ preview, busy, error }} save={save} close={() => { setPreview(null); setError('') }} />}
  </section>
}
