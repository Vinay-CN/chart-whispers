'use client'

import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { outcomeCounts } from '../../lib/core/stats'
import { levelBoundsText, levelPercent } from './chart-levels'

export type LevelHistory = { touchedAt: number | null; rate: number | null }

const date = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' })
const percentage = new Intl.NumberFormat('en-IN', { style: 'percent', maximumFractionDigits: 1 })

export function LevelTooltip({ id, label, bounds, gap, database, savedHistory, historical }: {
  id: string; label: string; bounds: { low: number; high: number }; gap: number | null
  database?: SupabaseClient | null; savedHistory?: LevelHistory; historical: boolean
}) {
  const [loaded, setLoaded] = useState<LevelHistory | 'unavailable' | null>(null)
  useEffect(() => {
    if (!database || historical || savedHistory) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const [touch, respected, broken] = await Promise.all([
          database.from('alert_events').select('fired_at').eq('level_id', id).eq('kind', 'touched')
            .order('fired_at', { ascending: false }).limit(1).abortSignal(controller.signal).maybeSingle(),
          database.from('level_outcomes').select('id', { count: 'exact', head: true }).eq('level_id', id)
            .eq('result', 'respected').abortSignal(controller.signal),
          database.from('level_outcomes').select('id', { count: 'exact', head: true }).eq('level_id', id)
            .eq('result', 'broken').abortSignal(controller.signal),
        ])
        if (controller.signal.aborted) return
        if (touch.error || respected.error || broken.error) setLoaded('unavailable')
        else setLoaded({
          touchedAt: touch.data ? Date.parse(touch.data.fired_at) : null,
          rate: outcomeCounts(respected.count ?? 0, broken.count ?? 0).rate,
        })
      } catch {
        if (!controller.signal.aborted) setLoaded('unavailable')
      }
    }, 180)
    return () => { clearTimeout(timer); controller.abort() }
  }, [database, historical, id, savedHistory])

  const history = savedHistory ?? loaded
  const touched = history && history !== 'unavailable' ? history.touchedAt : null
  const rate = history && history !== 'unavailable' ? history.rate : null
  const pending = !!database && !historical && history === null
  return <aside role="tooltip" className="chart-level-tooltip">
    <strong>{label} {levelBoundsText(bounds)}</strong>
    <dl>
      <div><dt>Distance</dt><dd>{levelPercent(gap)}</dd></div>
      <div><dt>Last touched</dt><dd>{pending ? 'Loading…' : history === 'unavailable' ? 'Unavailable' :
        touched === null ? 'No recorded touch' : date.format(touched)}</dd></div>
      <div><dt>{historical ? 'Replay hit rate' : 'Hit rate'}</dt><dd>{pending ? 'Loading…' : history === 'unavailable' ? 'Unavailable' :
        rate === null ? 'No outcomes' : percentage.format(rate)}</dd></div>
    </dl>
  </aside>
}
