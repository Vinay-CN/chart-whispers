import type { SupabaseClient } from '@supabase/supabase-js'
import { configuredMarket } from '../providers/market-config'
import { day, session, type Calendar } from '../core'
import { recentSessionRange, type OutcomeSample } from '../core/stats'
import { demoTime } from './market'
import type { Instrument, SavedLevel } from './model'

export type StatsHistory = { calendar?: Calendar; now: number; samples: OutcomeSample[] | null }

export function demoOutcomes(levels: readonly SavedLevel[], catalog: readonly Instrument[]): StatsHistory {
  const samples: OutcomeSample[] = []
  if (!levels.length) return { now: demoTime, samples }
  for (let now = demoTime, index = 0; index < 90; now -= day) {
    if (!session(now)) continue
    for (let slot = 0; slot < 2; slot++) {
      const n = index * 2 + slot
      const level = levels[n % levels.length]
      samples.push({
        at: now, result: n % 3 !== 2 || n % 60 === 59 ? 'respected' : 'broken',
        symbol: level.symbol, label: level.label, kind: level.trend_role ?? (level.kind === 'trendline' ? 'support' : level.kind),
        timeframe: level.timeframe, sector: catalog.find(item => item.symbol === level.symbol)?.sector ?? 'Unknown',
      })
    }
    index++
  }
  return { now: demoTime, samples }
}

export async function statsHistory(database: SupabaseClient, levels: readonly SavedLevel[], catalog: readonly Instrument[]): Promise<StatsHistory> {
  const now = Date.now()
  const calendar = configuredMarket()
  const range = recentSessionRange(now, 90, calendar)
  const byId = new Map(levels.map(level => [level.id, level]))
  const sectors = new Map(catalog.map(item => [item.symbol, item.sector]))
  const samples: OutcomeSample[] = []
  const size = 500
  for (let offset = 0;; offset += size) {
    const result = await database.from('level_outcomes').select('id,level_id,result,recorded_at')
      .gte('recorded_at', new Date(range.from).toISOString()).lte('recorded_at', new Date(range.to).toISOString())
      .order('recorded_at', { ascending: false }).order('id').range(offset, offset + size - 1)
    if (result.error) return { calendar, now, samples: null }
    for (const row of result.data) {
      const level = byId.get(row.level_id)
      if (!level || (row.result !== 'respected' && row.result !== 'broken')) continue
      const kind = level.kind === 'trendline' ? level.trend_role : level.kind
      if (!kind) continue
      samples.push({ at: Date.parse(row.recorded_at), result: row.result, symbol: level.symbol, label: level.label,
        kind, timeframe: level.timeframe, sector: sectors.get(level.symbol) ?? 'Unknown' })
    }
    if (result.data.length < size) return { calendar, now, samples }
  }
}
