'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { WorkspaceData } from '../lib/db/levels'
import { appendEdits, applyEdits, decodePending, offlineKey, reconcile, replacePending,
  resolveConflict, type Conflict, type PendingEdit } from '../lib/db/offline-levels'
import type { SavedLevel } from '../lib/workspace/model'

const changed = 'chart-whispers:pending'
function subscribe(refresh: () => void) {
  const events = ['storage', changed, 'online', 'offline']
  events.forEach(name => window.addEventListener(name, refresh))
  return () => events.forEach(name => window.removeEventListener(name, refresh))
}
const connected = () => navigator.onLine
const serverConnected = () => true
const empty = () => null

export function useOfflineLevels(owner: string | undefined, database: SupabaseClient | null, live: WorkspaceData,
  setLive: Dispatch<SetStateAction<WorkspaceData>>) {
  const router = useRouter()
  const online = useSyncExternalStore(subscribe, connected, serverConnected)
  const raw = useSyncExternalStore(subscribe, () => {
    try { return owner ? localStorage.getItem(offlineKey(owner)) : null } catch { return 'unavailable' }
  }, empty)
  const parsed = useMemo(() => decodePending(raw), [raw])
  const queue = parsed ?? []
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState<{ snapshot: string; value: Conflict }>()
  const current = conflict?.snapshot === raw ? conflict?.value : undefined
  const levels = applyEdits(live.levels, queue)
  const replace = useCallback(async (next: PendingEdit[]) => {
    if (!owner || !parsed) throw new Error('Offline storage unavailable. Reconnect to save your changes.')
    const write = () => replacePending(localStorage, owner, raw, next)
    // Cross-tab writers take the lock only for the local comparison and write.
    if (navigator.locks) await navigator.locks.request(offlineKey(owner), write)
    else write()
    window.dispatchEvent(new Event(changed))
  }, [owner, raw, parsed])

  const accept = useCallback((confirmed: PendingEdit[]) => {
    setLive(previous => {
      const deleted = new Set(confirmed.filter(item => !item.after).map(item => item.id))
      return { ...previous, levels: applyEdits(previous.levels, confirmed),
        journal: previous.journal?.filter(entry => !deleted.has(entry.level_id)) }
    })
  }, [setLive])

  const sync = useCallback(async () => {
    if (!owner || !database || !parsed?.length || !navigator.onLine || current) return
    setSyncing(true)
    setError('')
    try {
      // Retire successful prefixes in small batches. Each RPC is safe to retry.
      const result = await reconcile(database, owner, parsed.slice(0, 20))
      const next = parsed.slice(result.confirmed.length)
      if (result.conflict) setConflict({ snapshot: JSON.stringify(next), value: result.conflict })
      if (result.confirmed.length) {
        await replace(next)
        accept(result.confirmed)
        if (!next.length) router.refresh()
      }
    } catch {
      setError('Sync paused. Check your connection and sign in to the original account to retry.')
    } finally { setSyncing(false) }
  }, [owner, database, parsed, current, replace, accept, router])

  useEffect(() => {
    if (!online || !parsed?.length || current) return
    const timer = window.setTimeout(sync, 80)
    return () => window.clearTimeout(timer)
  }, [online, parsed, current, sync])

  async function enqueue(edits: SavedLevel[], removeId?: string) {
    const next = appendEdits(queue, levels, edits, removeId)
    await replace(next)
  }

  async function resolve(useLocal: boolean) {
    if (!current) return
    try {
      await replace(resolveConflict(queue, current, useLocal))
      accept([{ id: current.id, before: null, after: current.remote }])
      setError('')
      setConflict(undefined)
      if (!useLocal) router.refresh()
    } catch { setError('The queue has changed. Check the pending levels and retry.') }
  }

  return { online, queue, levels, enqueue, resolve, syncing, sync, conflict: current,
    error: !parsed ? 'Offline storage unavailable. Check site storage before making changes.' : queue.length ? error : '' }
}

function version(level: SavedLevel | null) {
  if (!level) return <span>Deleted</span>
  return <details>
    <summary>{level.symbol} · {level.label} ₹{level.low}{level.high !== level.low && '–' + level.high}
      {' · '}{level.timeframe} · {level.kind} · {level.active ? 'Active' : 'Inactive'}</summary>
    <p>Notes · {level.notes || 'None'}</p>
    <p>Tags · {level.tags.join(', ') || 'None'}</p>
    <p>Last reviewed · {level.lastReviewedAt || 'Never'}</p>
    {level.kind === 'trendline' && <p>{level.trend_role} · {level.p1} at {new Date(level.t1!).toISOString()} →
      {' '}{level.p2} at {new Date(level.t2!).toISOString()}</p>}
  </details>
}

export function OfflineStatus({ state, demo }: { state: ReturnType<typeof useOfflineLevels>; demo: boolean }) {
  const { online, queue, conflict, resolve, syncing, sync, error } = state
  if (!queue.length && online && !error) return null
  const local = conflict && queue.filter(edit => edit.id === conflict.id).at(-1)
  return <section className="panel stack" aria-label="Level sync" style={{ overflowWrap: 'anywhere' }}>
    {!online && <p role="status">{demo ? 'Offline · Demo changes stay on this device.' :
      'Offline · Level edits will sync when you reconnect. Other actions need a connection.'}</p>}
    {queue.length > 0 && <div className="actions">
      <span role="status">{queue.length} level {queue.length === 1 ? 'edit' : 'edits'} pending on this device{syncing && ' · Syncing…'}</span>
      {online && !conflict && <button type="button" disabled={syncing} onClick={sync}>Retry sync</button>}
    </div>}
    {error && online && <p role="alert">{error}</p>}
    {conflict && local && <>
      <strong>Level changed on another device. Choose which version to keep.</strong>
      <div>This device {version(local.after)}</div>
      <div>Server {version(conflict.remote)}</div>
      <div className="actions">
        <button type="button" disabled={!online} onClick={() => resolve(false)}>Keep server version</button>
        <button type="button" disabled={!online} onClick={() => resolve(true)}>
          {local.after ? 'Use this device’s version' : 'Delete server level'}</button>
      </div>
    </>}
  </section>
}
