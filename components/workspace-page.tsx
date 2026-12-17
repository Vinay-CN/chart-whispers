import { notFound, redirect } from 'next/navigation'
import { authConfig, serverSupabase } from '../lib/db/server'
import { fromRow, type LevelRow, type WorkspaceData } from '../lib/db/levels'
import { instruments, sampleLevels } from '../lib/workspace/server'
import { Workspace } from './workspace'
import { demoBoards, readFilters, type Board, type Frame } from '../lib/workspace/board'
import { timeframes } from '../lib/workspace/model'

export async function WorkspacePage({ demo, screen, add, symbol, timeframe }: {
  demo: boolean; screen: 'levels' | 'dashboard' | 'board' | 'chart'; add?: boolean; symbol?: string; timeframe?: string
}) {
  const initial: WorkspaceData = { levels: [], templates: [], distanceMode: 'percent', approachPct: 0.5 }
  const config = demo ? null : authConfig()
  let userId: string | undefined
  let boards: Board[] = demo ? demoBoards : []
  const instrument = instruments.find(row => row.symbol === symbol)
  if (screen === 'chart' && !instrument) notFound()
  const frame = timeframes.find(tf => tf === timeframe) ?? '15m' satisfies Frame
  if (demo) initial.levels = await sampleLevels()
  else {
    const supabase = await serverSupabase()
    if (!supabase) redirect('/login')
    const { data: auth } = await supabase.auth.getUser()
    if (!auth.user) redirect('/login')
    userId = auth.user.id
    const [levels, templates, settings, savedBoards] = await Promise.all([
      supabase.from('levels').select('*').order('created_at'),
      supabase.from('level_templates').select('id,name,levels').order('name'),
      supabase.from('user_settings').select('distance_mode,approach_pct').maybeSingle(),
      screen === 'board' ? supabase.from('boards').select('id,name,filters,layout').order('name') : null,
    ])
    if (levels.error || templates.error || settings.error || savedBoards?.error) {
      return <main className="landing"><div className="panel">Could not load your workspace. Reload to retry.</div></main>
    }
    initial.levels = (levels.data as LevelRow[]).map(fromRow)
    initial.templates = templates.data
    initial.distanceMode = settings.data?.distance_mode === 'atr' ? 'atr' : 'percent'
    initial.approachPct = settings.data?.approach_pct ?? 0.5
    boards = (savedBoards?.data ?? []).map(row => ({ ...row, filters: readFilters(row.filters), layout: row.layout ?? {} }))
  }
  return <Workspace key={screen + ':' + (symbol ?? '')}
    {...{ initial, screen, demo, config, userId, add, boards, instrument, frame }} catalog={instruments} />
}
