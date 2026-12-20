import { hitRate, sessionMidnight } from '../core'
import { recentSessionRange } from '../core/stats'
import { configuredMarket } from '../providers/market-config'
import type { SavedLevel } from './model'
import type { SupabaseClient } from '@supabase/supabase-js'
import { demoTime } from './market'

type AlertKind = 'approaching' | 'touched' | 'broken'
type Alert = { id: string; symbol: string; label: string | null; kind: AlertKind; price: number; at: number }
export type Activity = { alerts: Alert[] | null; outcomes: { rate: number | null; held: number; total: number } | null }

export async function workspaceAlerts(database: SupabaseClient, limit: number, through = Date.now(), from?: number): Promise<Activity['alerts']> {
  const query = database.from('alert_events').select('id,kind,price,fired_at,levels(symbol,label)')
    .lte('fired_at', new Date(through).toISOString()).order('fired_at', { ascending: false }).order('id').limit(limit)
  if (from !== undefined) query.gte('fired_at', new Date(from).toISOString())
  const events = await query
  if (events.error) return null
  return events.data.map(entry => {
    const parent = Array.isArray(entry.levels) ? entry.levels[0] : entry.levels
    return { id: entry.id, symbol: parent?.symbol ?? 'Level', label: parent?.label ?? null,
      kind: entry.kind as AlertKind, price: entry.price, at: Date.parse(entry.fired_at) }
  })
}

export async function workspaceActivity(database: SupabaseClient | null, demoLevels?: SavedLevel[]): Promise<Activity> {
  if (demoLevels) {
    const alerts = ([
      ['RELIANCE', 'S1', 'approaching', 4],
      ['TATASTEEL', 'R1', 'touched', 20],
      ['HDFCBANK', 'S1', 'broken', 46],
      ['SBIN', 'S1', 'touched', 66],
    ] as const).flatMap(([symbol, label, kind, minutes]): Alert[] => {
      const level = demoLevels.find(item => item.symbol === symbol && item.label === label)
      return level ? [{ id: level.id, symbol, label, kind, price: level.low, at: demoTime - minutes * 60_000 }] : []
    })
    const example = Array.from({ length: 60 }, (_, index) => ({ symbol: '', result: index < 41 ? 'respected' as const : 'broken' as const }))
    return { alerts, outcomes: { rate: hitRate(example), held: 41, total: example.length } }
  }
  if (!database) return { alerts: null, outcomes: null }

  const now = Date.now()
  const range = recentSessionRange(now, 30, configuredMarket())
  const count = (result: 'respected' | 'broken') => database.from('level_outcomes').select('id', { head: true, count: 'exact' })
    .gte('recorded_at', new Date(range.from).toISOString()).lte('recorded_at', new Date(range.to).toISOString()).eq('result', result)
  const [alerts, respected, broken] = await Promise.all([
    workspaceAlerts(database, 4, now, sessionMidnight(now)), count('respected'), count('broken'),
  ])
  const held = respected.count ?? 0
  const total = held + (broken.count ?? 0)
  return { alerts, outcomes: respected.error || broken.error ? null : {
    held, total, rate: total > 0 ? held / total : null,
  } }
}
