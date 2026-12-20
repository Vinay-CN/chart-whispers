'use client'

import { createBrowserClient } from '@supabase/ssr'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { useState, useSyncExternalStore } from 'react'
import { fromRow, toRow, type JournalEntry, type LevelRow, type WorkspaceData } from '../lib/db/levels'
import { demoRevision, normalizeLevel, type Instrument, type SavedLevel, type Template } from '../lib/workspace/model'
import type { StatsHistory } from '../lib/workspace/stats'
import type { BacktestRecord } from './backtest-panel'
import type { Activity } from '../lib/workspace/activity'
import { Dashboard } from './dashboard'
import { Levels } from './levels'
import { OfflineStatus, useOfflineLevels } from './offline-levels'
import type { Board, Frame } from '../lib/workspace/board'

import { applyDemoReview, type ReviewChange } from '../lib/core/review'
import { saveReview } from '../lib/db/review'
import { demoTime } from '../lib/workspace/market'

const Review = dynamic(() => import('./review/review').then(module => module.Review))
const WatchBoard = dynamic(() => import('./board/watch-board').then(module => module.WatchBoard), { loading: () => <h1>Watch Board</h1> })
const Settings = dynamic(() => import('./settings').then(module => module.Settings))
const StatsPage = dynamic(() => import('./stats-page').then(module => module.StatsPage))
const FullChart = dynamic(() => import('./board/full-chart').then(module => module.FullChart))

const storageKey = 'chart-whispers:demo:v1'
const storageEvent = 'chart-whispers:workspace'
function subscribe(listener: () => void) {
  window.addEventListener('storage', listener)
  window.addEventListener(storageEvent, listener)
  return () => {
    window.removeEventListener('storage', listener)
    window.removeEventListener(storageEvent, listener)
  }
}
const read = () => {
  try { return localStorage.getItem(storageKey) } catch { return null }
}
const server = () => null
const hydrated = () => true
const hydrating = () => false
const noop = () => () => {}
function readDemo(cache: string | null, fallback: WorkspaceData): WorkspaceData {
  if (!cache) return fallback
  try {
    const parsed = JSON.parse(cache) as WorkspaceData & { seedVersion?: number }
    if (!Array.isArray(parsed?.levels) || !Array.isArray(parsed.templates)) return fallback
    if (parsed.seedVersion === 2) return parsed
    // Refresh the old built-in anchors while keeping user-created or materially edited levels.
    const seeds = new Map(fallback.levels.map(level => [level.id, level]))
    return { ...parsed, levels: parsed.levels.map(level => {
      const seed = seeds.get(level.id)
      if (!seed || level.revision !== 1) return level
      const { low, high, t1, t2, p1, p2, kind, trend_role } = seed
      return { ...level, low, high, t1, t2, p1, p2, kind, trend_role }
    }) }
  } catch {
    return fallback
  }
}

export function Workspace({ demo, screen, initial, config, userId, catalog, add, boards, instrument, frame, activity, stats, journalUnavailable }: {
  demo: boolean; screen: 'levels' | 'review' | 'dashboard' | 'board' | 'chart' | 'stats' | 'settings'; initial: WorkspaceData; userId?: string
  config: { url: string; key: string } | null; catalog: Instrument[]; add?: boolean
  boards: Board[]; instrument?: Instrument; frame: Frame; activity?: Activity; stats?: StatsHistory; journalUnavailable: boolean
}) {
  const router = useRouter()
  const cache = useSyncExternalStore(subscribe, read, server)
  const ready = useSyncExternalStore(noop, hydrated, hydrating)
  const [database] = useState(() => config ? createBrowserClient(config.url, config.key) : null)
  const [live, setLive] = useState(initial)
  const offline = useOfflineLevels(userId, database, live, setLive)
  const [saving, setBusy] = useState(false)
  const busy = saving || offline.syncing
  const [message, setMessage] = useState('')
  const data = demo ? readDemo(cache, initial) : { ...live, levels: offline.levels }

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setMessage('')
    try {
      await action()
      setMessage('Saved.')
      return true
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not save. Try again.')
      return false
    } finally { setBusy(false) }
  }

  function setData(next: WorkspaceData) {
    if (demo) {
      localStorage.setItem(storageKey, JSON.stringify({ ...next, seedVersion: 2 }))
      window.dispatchEvent(new Event(storageEvent))
    } else setLive(next)
  }

  async function persist(edits: SavedLevel[]) {
    const levels = edits.map(level => normalizeLevel(level, catalog))
    const previous = new Map(data.levels.map(level => [level.id, level]))
    let saved: SavedLevel[]
    if (demo) saved = levels.map(level => {
      const prior = previous.get(level.id)
      return demoRevision(prior ? level : { ...level, createdAt: new Date().toISOString() }, prior)
    })
    else {
      if (!database || !userId) throw new Error('Sign in to save your levels.')
      if (!navigator.onLine || offline.queue.length) return offline.enqueue(levels)
      const edit = levels.length === 1 ? previous.get(levels[0].id) : undefined
      const query = edit ? database.from('levels').update(toRow(levels[0], userId))
        .eq('id', edit.id).eq('revision', edit.revision) : database.from('levels').insert(levels.map(level => toRow(level, userId)))
      const result = await query.select('*')
      if (result.status === 0) return offline.enqueue(levels)
      if (result.error || result.data.length !== levels.length) throw new Error('Could not save those levels. Reload and try again.')
      saved = (result.data as LevelRow[]).map(fromRow)
    }
    const replacements = new Map(saved.map(level => [level.id, level]))
    setData({ ...data, levels: [...data.levels.map(level => replacements.get(level.id) ?? level),
      ...saved.filter(level => !previous.has(level.id))] })
    if (!demo) router.refresh()
  }

  async function persistReview(changes: ReviewChange[]) {
    if (!changes.length) throw new Error('Choose at least one level to review.')
    if (demo) {
      const latest = readDemo(read(), initial)
      const ids = changes.filter(change => !change.previous).map(() => crypto.randomUUID())
      const levels = applyDemoReview(latest.levels, changes, new Date(demoTime).toISOString(), ids)
      setData({ ...latest, levels })
      return
    }
    if (!database || !userId) throw new Error('Sign in to review your levels.')
    if (!navigator.onLine || offline.queue.length || offline.syncing) {
      throw new Error('Reconnect and sync pending levels before saving a review.')
    }
    setData({ ...data, levels: await saveReview(database, data.levels, changes) })
    router.refresh()
  }

  async function remove(id: string) {
    if (database) {
      const previous = data.levels.find(level => level.id === id)
      if (!previous) throw new Error('Level unavailable. Reload your workspace.')
      if (!navigator.onLine || offline.queue.length) return offline.enqueue([], id)
      const result = await database.from('levels').delete().eq('id', id).eq('revision', previous.revision).select('id')
      if (result.status === 0) return offline.enqueue([], id)
      if (result.error || result.data.length !== 1) throw new Error('Could not delete the level. Reload and compare changes.')
    }
    setData({ ...data, levels: data.levels.filter(level => level.id !== id),
      journal: data.journal?.filter(entry => entry.level_id !== id) })
    if (!demo) router.refresh()
  }

  async function saveNote(entry: JournalEntry, editing: boolean) {
    let saved = { ...entry, note: entry.note.trim() }
    if (!saved.note || saved.note.length > 2000) throw new Error('Enter a note of up to 2,000 characters.')
    if (!data.levels.some(level => level.id === saved.level_id)) throw new Error('The level is unavailable.')
    if (!demo) {
      if (!database || !userId) throw new Error('Sign in to save journal notes.')
      const query = editing
        ? database.from('journal_entries').update({ note: saved.note }).eq('id', saved.id).eq('level_id', saved.level_id)
        : database.from('journal_entries').insert({ id: saved.id, level_id: saved.level_id, note: saved.note, user_id: userId })
      const result = await query.select('id,level_id,note,created_at').single()
      if (result.error) throw new Error('Could not save the journal note.')
      saved = result.data
    }
    setData({ ...data, journal: [saved, ...(data.journal ?? []).filter(item => item.id !== saved.id)]
      .sort((a, b) => b.created_at.localeCompare(a.created_at)) })
    if (!demo) router.refresh()
  }

  async function deleteNote(id: string) {
    if (!demo) {
      if (!database) throw new Error('Sign in to delete journal notes.')
      const result = await database.from('journal_entries').delete().eq('id', id)
      if (result.error) throw new Error('Could not delete the journal note.')
    }
    setData({ ...data, journal: data.journal?.filter(entry => entry.id !== id) })
    if (!demo) router.refresh()
  }

  const journal = { entries: data.journal ?? [], saveNote, deleteNote, unavailable: journalUnavailable }

  async function saveTemplate(template: Template) {
    if (database) {
      const result = await database.from('level_templates').insert({ ...template, user_id: userId })
      if (result.error) throw new Error('Could not save the template.')
    }
    setData({ ...data, templates: [...data.templates, template] })
  }

  function setMode(mode: WorkspaceData['distanceMode']) {
    void run(async () => {
      if (database) {
        const result = await database.from('user_settings').upsert({ user_id: userId, distance_mode: mode })
        if (result.error) throw new Error('Could not save the distance unit.')
      }
      setData({ ...data, distanceMode: mode })
    })
  }

  const backtest = {
    settings: { approachPct: data.approachPct, cooldownMin: data.cooldownMin ?? 30 },
    async save(rows: BacktestRecord[]) {
      if (demo) {
        const key = 'chart-whispers:demo-backtest-runs'
        const previous = JSON.parse(localStorage.getItem(key) ?? '[]') as BacktestRecord[]
        const runId = rows[0].result.runId
        localStorage.setItem(key, JSON.stringify([...rows, ...previous.filter(row => row.result.runId !== runId)]))
        return
      }
      if (!database || !userId) throw new Error('Sign in to save your backtest.')
      const result = await database.from('backtest_runs').upsert(rows.map(row => ({ ...row, user_id: userId })), {
        onConflict: 'id', ignoreDuplicates: true,
      })
      if (result.error) throw new Error('Could not save your backtest.')
    },
  }

  return (
    <main className="shell">
      <OfflineStatus state={offline} demo={demo} />
      {message && (!offline.queue.length || message !== 'Saved.') && <p className="flash" role="status">{message}</p>}
      {screen === 'review' && (ready ? <Review {...{ catalog, demo, persistReview }} levels={data.levels} /> : <h1>Review</h1>)}
      {screen === 'levels' && (ready ? <Levels {...{ catalog, demo, persist, remove, saveTemplate, run, busy }}
        journal={journal} levels={data.levels} templates={data.templates} add={!!add} /> : <h1>Levels</h1>)}
      {screen === 'board' && (ready ? <WatchBoard {...{ catalog, demo, userId, database }}
        levels={data.levels} initialBoards={boards} initialMode={data.distanceMode} threshold={data.approachPct} /> : <h1>Watch Board</h1>)}
      {screen === 'chart' && instrument && <FullChart {...{ instrument, demo, frame, catalog, busy, persist, remove, run, journal, backtest, database }} levels={data.levels} />}
      {screen === 'settings' && ready && <Settings {...{ database, userId, data, setData, busy, run, boards, activity, stats }} />}
      {screen === 'stats' && stats && <StatsPage history={stats} interval={data.staleReviewDays ?? 14} {...{ catalog, demo, busy, activity }}
        levels={data.levels} journal={journal.entries} access={backtest} review={(level, deactivate) =>
          void run(() => persist([deactivate ? { ...level, active: false } : { ...level, lastReviewedAt: new Date().toISOString() }]))} />}
      {screen === 'dashboard' && activity && <Dashboard levels={data.levels} {...{ catalog, demo, activity, setMode, busy, persist, remove, run }}
        mode={data.distanceMode} threshold={data.approachPct} />}
    </main>
  )
}
