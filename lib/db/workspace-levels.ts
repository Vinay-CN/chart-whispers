import type { SupabaseClient } from '@supabase/supabase-js'
import type { LevelRow } from './levels'

/** A single multi-timeframe workspace can exceed PostgREST's response cap. */
export async function workspaceLevels(database: SupabaseClient): Promise<LevelRow[] | null> {
  const rows: LevelRow[] = []
  const size = 500
  let total: number | null = null
  do {
    const page = await database.from('levels').select('*', { count: 'exact' })
      .order('created_at').order('id').range(rows.length, rows.length + size - 1)
    if (page.error || page.count === null) return null
    // A concurrent edit can move a row across a page boundary. Never show a partial scan.
    if (total !== null && total !== page.count) return null
    total = page.count
    if (!page.data.length && rows.length < total) return null
    rows.push(...page.data as LevelRow[])
  } while (rows.length < total)
  return new Set(rows.map(row => row.id)).size === total ? rows : null
}
