import type { SupabaseClient } from '@supabase/supabase-js'
import type { ReviewChange } from '../core/review'
import { fromRow, type LevelRow } from './levels'
import type { SavedLevel } from '../workspace/model'

export async function saveReview(database: SupabaseClient, levels: SavedLevel[], edits: ReviewChange[]) {
  const changes = edits.map(({ previous, symbol, label, kind, low, high, timeframe }) => ({
    id: previous?.id, expected: previous?.revision, symbol, timeframe, kind, label: previous?.label ?? label,
    // Review-only cells keep the exact numeric bounds stored in Postgres.
    ...(low !== previous?.low || high !== previous?.high ? { low, high } : {}),
  }))
  const { data, error } = await database.rpc('save_level_review', { changes })
  if (error || !Array.isArray(data) || data.length !== edits.length) {
    throw new Error(error?.message === 'Review conflict'
      ? 'Levels changed on another device. Reload and compare the new values.'
      : 'Could not save the review. Check connectivity and the level review migration before retrying.')
  }
  const merged = new Map(levels.map(level => [level.id, level]))
  for (const row of data as LevelRow[]) merged.set(row.id, fromRow(row))
  return [...merged.values()]
}
