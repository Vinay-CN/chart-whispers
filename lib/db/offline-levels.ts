import { demoRevision, type SavedLevel } from '../workspace/model'
import { fromRow, toRow, type LevelRow } from './levels'

export type PendingEdit = { id: string; before: SavedLevel | null; after: SavedLevel | null }
export type Conflict = { id: string; remote: SavedLevel | null }
export const offlineKey = (owner: string) => 'chart-whispers:offline-levels:v1:' + owner

export function appendEdits(queue: PendingEdit[], current: SavedLevel[], edits: SavedLevel[], removeId?: string) {
  const originals = new Map(current.map(level => [level.id, level]))
  const next = [...queue]
  for (const edit of edits) {
    const before = originals.get(edit.id)
    next.push({ id: edit.id, before: before ?? null, after: demoRevision(edit, before) })
  }
  if (removeId) {
    const before = originals.get(removeId)
    if (!before) throw new Error('The level is unavailable.')
    next.push({ id: removeId, before, after: null })
  }
  return next
}

export function applyEdits(current: SavedLevel[], edits: PendingEdit[]) {
  if (!edits.length) return current
  const merged = new Map(current.map(level => [level.id, level]))
  for (const { id, after } of edits) {
    if (after) merged.set(id, after)
    else merged.delete(id)
  }
  return [...merged.values()]
}

export function resolveConflict(queue: PendingEdit[], { id, remote }: Conflict, useLocal: boolean) {
  const local = queue.filter(item => item.id === id).at(-1)
  const rest = queue.filter(item => item.id !== id)
  if (!useLocal || !local || (!local.after && !remote)) return rest
  // An explicit choice still has to match the version shown in the conflict panel.
  const after = local.after && demoRevision(local.after, remote ?? undefined)
  return [{ id, before: remote, after }, ...rest]
}

type Database = {
  auth: { getUser(): Promise<{ data: { user: { id: string } | null } }> }
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error?: unknown }>
}

export async function reconcile(database: Database, owner: string, queue: PendingEdit[]) {
  const { data } = await database.auth.getUser()
  if (data.user?.id !== owner) throw new Error('Sign in to the original account to sync pending edits.')
  const row = (level: SavedLevel | null) => level && { ...toRow(level, owner), revision: level.revision }
  const confirmed: PendingEdit[] = []
  let conflict: Conflict | undefined
  for (const edit of queue) {
    try {
      const result = await database.rpc('reconcile_level', {
        expected_owner: owner, before_edit: row(edit.before), after_edit: row(edit.after),
      })
      const reply = result.data as { conflict: boolean; level: LevelRow | null } | null
      if (result.error || typeof reply?.conflict !== 'boolean' || reply.level === undefined ||
        (reply.level && reply.level.id !== edit.id) || (!reply.conflict && !!reply.level !== !!edit.after)) break
      const remote = reply.level ? fromRow(reply.level) : null
      if (reply.conflict) {
        conflict = { id: edit.id, remote }
        break
      }
      confirmed.push({ ...edit, after: remote })
    } catch { break }
  }
  if (!confirmed.length && !conflict) throw new Error('Sync interrupted. Your edits are still pending.')
  return { confirmed, conflict, remaining: queue.slice(confirmed.length) }
}

export function decodePending(raw: string | null): PendingEdit[] | null {
  if (raw === null) return []
  try {
    const edits = JSON.parse(raw)
    if (Array.isArray(edits) && edits.every(edit => edit && typeof edit.id === 'string' &&
      (edit.before || edit.after) && [edit.before, edit.after].every(level => level === null ||
        (level?.id === edit.id && Number.isInteger(level.revision) && typeof level.symbol === 'string' &&
          typeof level.label === 'string' && Array.isArray(level.tags) && level.low > 0 && level.high >= level.low)))) return edits
  } catch {}
  // Never interpret corrupted or inaccessible storage as an empty queue.
  return null
}

export function replacePending(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, owner: string,
  snapshot: string | null, next: PendingEdit[]) {
  const key = offlineKey(owner)
  if (storage.getItem(key) !== snapshot) throw new Error('Pending edits changed in another tab. Check the levels and retry.')
  if (next.length) storage.setItem(key, JSON.stringify(next))
  else storage.removeItem(key)
}
