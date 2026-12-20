import { expect, it, vi } from 'vitest'
import { appendEdits, applyEdits, decodePending, offlineKey, reconcile, replacePending, resolveConflict, type PendingEdit } from '../lib/db/offline-levels'
import { toRow } from '../lib/db/levels'
import type { SavedLevel } from '../lib/workspace/model'

const base: SavedLevel = { id: 'l', symbol: 'RELIANCE', label: 'S1', low: 100, high: 100, kind: 'support',
  active: true, revision: 1, tags: [], timeframe: '1D', notes: '' }
const next = { ...base, high: 102 }
const pending = appendEdits([], [base], [next])
const fake = (id: string, reply: object) => ({
  auth: { getUser: async () => ({ data: { user: { id } } }) }, rpc: vi.fn().mockResolvedValue(reply),
})

it('projects offline creates, changes and deletions in order using D2', () => {
  const added = appendEdits([], [], [base])
  const changed = appendEdits(added, [base], [next])
  const levels = applyEdits([], changed)
  expect(levels).toEqual([{ ...next, revision: 2 }])
  const reviewed = appendEdits(changed, levels, [{ ...levels[0], notes: 'Owner notes' }])
  expect(applyEdits([], reviewed)[0]).toMatchObject({ notes: 'Owner notes', revision: 2 })
  expect(applyEdits([], appendEdits(reviewed, applyEdits([], reviewed), [], base.id))).toEqual([])
})

it('keeps owner queues separate and refuses to replay under a different identity', async () => {
  expect(offlineKey('a')).not.toEqual(offlineKey('b'))
  const db = fake('b', {})
  await expect(reconcile(db, 'a', pending)).rejects.toThrow(/original account/)
  expect(db.rpc).not.toHaveBeenCalled()
})

it('does not retire failed or ambiguous writes and keeps later actions behind a conflict', async () => {
  const rows = appendEdits(pending, [base], [{ ...base, id: 'other' }])
  await expect(reconcile(fake('a', { error: {} }), 'a', rows)).rejects.toThrow(/pending/)
  const remote = { ...base, notes: 'Changed elsewhere' }
  const db = fake('a', { data: { conflict: true, level: { ...toRow(remote, 'a'), revision: 1 } } })
  const result = await reconcile(db, 'a', rows)
  expect(db.rpc).toHaveBeenCalledTimes(1)
  expect(result.remaining).toEqual(rows)
  expect(result.confirmed).toEqual([])
  expect(result.conflict?.remote?.notes).toBe(remote.notes)
  expect(resolveConflict(rows, result.conflict!, false)).toEqual(rows.slice(1))
  expect(resolveConflict(rows, result.conflict!, true)[0].before?.notes).toBe(remote.notes)
})

it('keeps the remote baseline on delete conflict and retires only server-confirmed changes', async () => {
  const changes = appendEdits(pending, [{ ...next, revision: 2 }], [], base.id)
  const db = fake('a', { data: { conflict: true, level: { ...toRow(base, 'a'), revision: 3 } } })
  db.rpc.mockResolvedValueOnce({ data: { conflict: false, level: { ...toRow(next, 'a'), revision: 2 } } })
  const result = await reconcile(db, 'a', changes)
  expect(result.confirmed).toHaveLength(1)
  expect(result.remaining).toHaveLength(1)
  expect(result.remaining[0].after).toBeNull()
  expect(db.rpc.mock.calls[1][1].before_edit.revision).toBe(2)
  const retry = resolveConflict(result.remaining, result.conflict!, true)
  expect(retry[0].before?.revision).toBe(3)
  const removed = await reconcile(fake('a', { data: { conflict: false, level: null } }), 'a', retry)
  expect(removed.remaining).toEqual([])
  expect(applyEdits([base], removed.confirmed)).toEqual([])
})

it('preserves confirmed prefixes when a subsequent request fails', async () => {
  const changes: PendingEdit[] = [...pending, ...pending]
  const db = fake('a', {})
  db.rpc.mockResolvedValueOnce({ data: { conflict: false, level: { ...toRow(next, 'a'), revision: 2 } } })
  db.rpc.mockRejectedValueOnce(new Error('Network offline'))
  const result = await reconcile(db, 'a', changes)
  expect(result.remaining).toEqual(pending)
  expect(result.confirmed).toHaveLength(1)
})

it('stops on an unreadable queue or a different tab editing the same queue', () => {
  expect(decodePending(null)).toEqual([])
  expect(decodePending('bad data')).toBeNull()
  expect(decodePending('[{}]')).toBeNull()
  expect(decodePending(JSON.stringify(pending))).toEqual(pending)
  const items = new Map<string, string>()
  const storage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => { items.set(key, value) },
    removeItem: (key: string) => { items.delete(key) },
  }
  replacePending(storage, 'user-a', null, pending)
  expect(() => replacePending(storage, 'user-a', null, [])).toThrow(/another tab/)
  expect(items.get(offlineKey('user-a'))).toBe(JSON.stringify(pending))
  replacePending(storage, 'user-a', JSON.stringify(pending), [])
  expect(items.size).toBe(0)
})

it('keeps a local change over a remote deletion as a new level only after confirmation', () => {
  const chosen = resolveConflict(pending, { id: base.id, remote: null }, true)
  expect(chosen).toEqual([{ id: base.id, before: null, after: next }])
  expect(resolveConflict(pending, { id: base.id, remote: null }, false)).toEqual([])
})
