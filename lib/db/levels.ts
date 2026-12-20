import type { SavedLevel, Template } from '../workspace/model'
import type { Timeframe } from '../core'

export type LevelRow = {
  id: string; symbol: string; label: string | null; kind: SavedLevel['kind']; trend_role: SavedLevel['trend_role']
  price_low: number; price_high: number; timeframe: Timeframe; source_timeframe: Timeframe | null
  t1: string | null; t2: string | null; p1: number | null; p2: number | null
  notes: string | null; tags: string[] | null; active: boolean; revision: number; last_reviewed_at: string | null; created_at: string
}

export function fromRow(row: LevelRow): SavedLevel {
  return {
    id: row.id, symbol: row.symbol, label: row.label ?? 'Custom', kind: row.kind, trend_role: row.trend_role,
    low: row.price_low, high: row.price_high, timeframe: row.timeframe, sourceTimeframe: row.source_timeframe,
    t1: row.t1 ? Date.parse(row.t1) : undefined, p1: row.p1 ?? undefined,
    t2: row.t2 ? Date.parse(row.t2) : undefined, p2: row.p2 ?? undefined,
    notes: row.notes ?? '', tags: row.tags ?? [], active: row.active,
    revision: row.revision, lastReviewedAt: row.last_reviewed_at, createdAt: row.created_at,
  }
}

export function toRow(level: SavedLevel, userId: string) {
  return {
    id: level.id, user_id: userId, symbol: level.symbol, label: level.label, kind: level.kind, trend_role: level.trend_role ?? null,
    price_low: level.low, price_high: level.high, timeframe: level.timeframe, source_timeframe: level.sourceTimeframe ?? null,
    t1: level.t1 === undefined ? null : new Date(level.t1).toISOString(), p1: level.p1 ?? null,
    t2: level.t2 === undefined ? null : new Date(level.t2).toISOString(), p2: level.p2 ?? null,
    notes: level.notes, tags: level.tags, active: level.active, last_reviewed_at: level.lastReviewedAt ?? null,
  }
}

export type JournalEntry = { id: string; level_id: string; note: string; created_at: string }
export type WorkspaceData = { staleReviewDays?: number; journal?: JournalEntry[]; levels: SavedLevel[]; templates: Template[]; distanceMode: 'percent' | 'atr'; approachPct: number; cooldownMin?: number }
