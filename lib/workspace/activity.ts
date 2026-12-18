import { day, hitRate, session, sessionDate } from '../core'
import type { SavedLevel } from './model'
import type { SupabaseClient } from '@supabase/supabase-js'
import { demoTime } from './market'

type AlertKind = 'approaching' | 'touched' | 'broken'
type Alert = { id: string; symbol: string; label: string | null; kind: AlertKind; price: number; at: number }
export type Activity = { alerts: Alert[] | null; outcomes: { rate: number | null; held: number; total: number } | null }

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
  let start = now
  let sessions = 0
  while (sessions < 30) {
    if (session(start)) sessions++
    if (sessions < 30) start -= day
  }
  const midnight = (at: number) => new Date(sessionDate(at) + 'T00:00:00+05:30').toISOString()
  const [events, respected, broken] = await Promise.all([
    database.from('alert_events').select('id,kind,price,fired_at,levels(symbol,label)')
      .gte('fired_at', midnight(now)).order('fired_at', { ascending: false }).limit(4),
    database.from('level_outcomes').select('id', { head: true, count: 'exact' }).gte('recorded_at', midnight(start))
      .eq('result', 'respected'),
    database.from('level_outcomes').select('id', { head: true, count: 'exact' }).gte('recorded_at', midnight(start))
      .eq('result', 'broken'),
  ])

  const alerts = events.error ? null : (events.data ?? []).map(entry => {
    const parent = (Array.isArray(entry.levels) ? entry.levels[0] : entry.levels) as { symbol: string; label: string | null } | null
    return { id: entry.id, symbol: parent?.symbol ?? 'Level', label: parent?.label ?? null,
      kind: entry.kind as AlertKind, price: entry.price, at: Date.parse(entry.fired_at) }
  })
  const held = respected.count ?? 0
  const total = held + (broken.count ?? 0)
  return { alerts, outcomes: respected.error || broken.error ? null : {
    held, total, rate: total > 0 ? held / total : null,
  } }
}
