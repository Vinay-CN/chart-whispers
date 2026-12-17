'use client'

import { createBrowserClient } from '@supabase/ssr'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { signOut } from '../app/login/actions'
import { fromRow, toRow, type LevelRow, type WorkspaceData } from '../lib/db/levels'
import { demoRevision, normalizeLevel, type Instrument, type SavedLevel, type Template } from '../lib/workspace/model'
import { Dashboard } from './dashboard'
import { Levels } from './levels'
import type { Board, Frame } from '../lib/workspace/board'

const WatchBoard = dynamic(() => import('./board/watch-board').then(module => module.WatchBoard), { loading: () => <h1>Watch Board</h1> })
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
    const parsed = JSON.parse(cache) as WorkspaceData
    return Array.isArray(parsed?.levels) && Array.isArray(parsed.templates) ? parsed : fallback
  } catch {
    return fallback
  }
}

export function Workspace({ demo, screen, initial, config, userId, catalog, add, boards, instrument, frame }: {
  demo: boolean; screen: 'levels' | 'dashboard' | 'board' | 'chart'; initial: WorkspaceData; userId?: string
  config: { url: string; key: string } | null; catalog: Instrument[]; add?: boolean
  boards: Board[]; instrument?: Instrument; frame: Frame
}) {
  const cache = useSyncExternalStore(subscribe, read, server)
  const ready = useSyncExternalStore(noop, hydrated, hydrating)
  const [database] = useState(() => config ? createBrowserClient(config.url, config.key) : null)
  const [live, setLive] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const data = demo ? readDemo(cache, initial) : live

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
      localStorage.setItem(storageKey, JSON.stringify(next))
      window.dispatchEvent(new Event(storageEvent))
    } else setLive(next)
  }

  async function persist(edits: SavedLevel[]) {
    const levels = edits.map(level => normalizeLevel(level, catalog))
    const previous = new Map(data.levels.map(level => [level.id, level]))
    let saved: SavedLevel[]
    if (demo) saved = levels.map(level => demoRevision(level, previous.get(level.id)))
    else {
      if (!database || !userId) throw new Error('Sign in to save your levels.')
      const edit = levels.length === 1 ? previous.get(levels[0].id) : undefined
      const query = edit ? database.from('levels').update(toRow(levels[0], userId))
        .eq('id', edit.id).eq('revision', edit.revision) : database.from('levels').insert(levels.map(level => toRow(level, userId)))
      const result = await query.select('*')
      if (result.error || result.data.length !== levels.length) throw new Error('Could not save those levels. Reload and try again.')
      saved = (result.data as LevelRow[]).map(fromRow)
    }
    const replacements = new Map(saved.map(level => [level.id, level]))
    setData({ ...data, levels: [...data.levels.map(level => replacements.get(level.id) ?? level),
      ...saved.filter(level => !previous.has(level.id))] })
  }

  async function remove(id: string) {
    if (database) {
      const result = await database.from('levels').delete().eq('id', id)
      if (result.error) throw new Error('Could not delete the level.')
    }
    setData({ ...data, levels: data.levels.filter(level => level.id !== id) })
  }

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

  const prefix = demo ? '/demo' : ''
  const Nav = demo ? 'a' : Link
  return <>
    <header className="shell-header"><div className="header-inner">
      <Nav href={prefix + '/dashboard'} className="brand">Chart Whispers</Nav>
      <nav aria-label="Workspace">
        <Nav href={prefix + '/dashboard'} aria-current={screen === 'dashboard' ? 'page' : undefined}>Dashboard</Nav>
        <Nav href={prefix + '/levels'} aria-current={screen === 'levels' ? 'page' : undefined}>Levels</Nav>
        <Nav href={prefix + '/board'} aria-current={screen === 'board' ? 'page' : undefined}>Watch Board</Nav>
      </nav>
      <div className="actions"><ThemeToggle />
        {demo ? <Link className="quiet" href="/login">Sign in</Link> : <form action={signOut}><button>Sign out</button></form>}</div>
    </div></header>
    <main className="shell">
      {demo && <p className="demo-note">Demo · Simulated prices from a market-session snapshot · Changes stay in this browser</p>}
      {message && <p className="flash" role="status">{message}</p>}
      {screen === 'levels' && (ready ? <Levels {...{ catalog, persist, remove, saveTemplate, run, busy }}
        levels={data.levels} templates={data.templates} add={!!add} /> : <h1>Levels</h1>)}
      {screen === 'board' && (ready ? <WatchBoard {...{ catalog, demo, userId, database }}
        levels={data.levels} initialBoards={boards} initialMode={data.distanceMode} threshold={data.approachPct} /> : <h1>Watch Board</h1>)}
      {screen === 'chart' && instrument && <FullChart {...{ instrument, demo, frame }} levels={data.levels} />}
      {screen === 'dashboard' && <Dashboard levels={data.levels} {...{ catalog, demo, setMode }}
        mode={data.distanceMode} threshold={data.approachPct} />}
    </main>
  </>
}

export function ThemeToggle() {
  useEffect(() => {
    try { document.documentElement.dataset.theme = localStorage.getItem('chart-whispers:theme') ?? '' } catch {}
  }, [])
  return <button aria-label="Toggle light or dark theme" title="Toggle light or dark theme" onClick={() => {
    const root = document.documentElement
    const dark = root.dataset.theme === 'dark' || (!root.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches)
    root.dataset.theme = dark ? 'light' : 'dark'
    try { localStorage.setItem('chart-whispers:theme', root.dataset.theme) } catch {}
  }}>Theme</button>
}
