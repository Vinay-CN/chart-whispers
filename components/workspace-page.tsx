import { notFound, redirect } from 'next/navigation'
import { authConfig, serverSupabase } from '../lib/db/server'
import { workspaceLevels } from '../lib/db/workspace-levels'
import { fromRow, type JournalEntry, type WorkspaceData } from '../lib/db/levels'
import { instruments, sampleLevels } from '../lib/workspace/server'
import { workspaceActivity, type Activity } from '../lib/workspace/activity'
import { demoOutcomes, statsHistory, type StatsHistory } from '../lib/workspace/stats'
import { Workspace } from './workspace'
import { demoBoards, readFilters, type Board, type Frame } from '../lib/workspace/board'
import { timeframes } from '../lib/workspace/model'

export async function WorkspacePage({ demo, screen, add, symbol, timeframe }: {
  demo: boolean; screen: 'levels' | 'review' | 'dashboard' | 'board' | 'chart' | 'stats' | 'settings'; add?: boolean; symbol?: string; timeframe?: string
}) {
  const initial: WorkspaceData = { levels: [], templates: [], distanceMode: 'percent', approachPct: 0.5 }
  const config = demo ? null : authConfig()
  let journalUnavailable = false
  let stats: StatsHistory | undefined
  let activity: Activity | undefined
  let userId: string | undefined
  let boards: Board[] = demo ? demoBoards : []
  const instrument = instruments.find(row => row.symbol === symbol)
  if (screen === 'chart' && !instrument) notFound()
  const frame = timeframes.find(tf => tf === timeframe) ?? '15m' satisfies Frame
  if (demo) {
    initial.levels = await sampleLevels()
    if (screen === 'dashboard' || screen === 'stats' || screen === 'settings') activity = await workspaceActivity(null, initial.levels)
    if (screen === 'stats' || screen === 'settings') stats = demoOutcomes(initial.levels, instruments)
  } else {
    const supabase = await serverSupabase()
    if (!supabase) redirect('/login')
    const { data: auth } = await supabase.auth.getUser()
    if (!auth.user) redirect('/login')
    userId = auth.user.id
    const [levels, templates, settings, savedBoards, summary, journal] = await Promise.all([
      workspaceLevels(supabase),
      supabase.from('level_templates').select('id,name,levels').order('name'),
      supabase.from('user_settings').select('distance_mode,approach_pct,cooldown_min,stale_review_days').maybeSingle(),
      screen === 'board' ? supabase.from('boards').select('id,name,filters,layout').order('name') : null,
      screen === 'dashboard' || screen === 'stats' ? workspaceActivity(supabase) : undefined,
      screen === 'chart' || screen === 'levels' || screen === 'stats' ? supabase.from('journal_entries')
        .select('id,level_id,note,created_at').order('created_at', { ascending: false }) : null,
    ])
    if (!levels || templates.error || settings.error || savedBoards?.error) {
      return <main className="landing"><div className="panel">Could not load your workspace. Reload to retry.</div></main>
    }
    initial.levels = levels.map(fromRow)
    if (screen === 'stats') stats = await statsHistory(supabase, initial.levels, instruments)
    initial.templates = templates.data
    journalUnavailable = !!journal?.error
    initial.journal = (journal?.data ?? []) as JournalEntry[]
    initial.distanceMode = settings.data?.distance_mode === 'atr' ? 'atr' : 'percent'
    initial.approachPct = settings.data?.approach_pct ?? 0.5
    initial.staleReviewDays = settings.data?.stale_review_days ?? 14
    initial.cooldownMin = settings.data?.cooldown_min ?? 30
    activity = summary
    boards = (savedBoards?.data ?? []).map(row => ({ ...row, filters: readFilters(row.filters), layout: row.layout ?? {} }))
  }
  return <Workspace key={(userId ?? 'demo') + ':' + screen + ':' + (symbol ?? '')}
    {...{ initial, screen, demo, config, userId, add, boards, instrument, frame, activity, stats, journalUnavailable }} catalog={instruments} />
}
