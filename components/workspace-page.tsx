import { redirect } from 'next/navigation'
import { authConfig, serverSupabase } from '../lib/db/server'
import { fromRow, type LevelRow, type WorkspaceData } from '../lib/db/levels'
import { instruments, sampleLevels } from '../lib/workspace/server'
import { Workspace } from './workspace'

export async function WorkspacePage({ demo, screen, add }: { demo: boolean; screen: 'levels' | 'dashboard'; add?: boolean }) {
  const initial: WorkspaceData = { levels: [], templates: [], distanceMode: 'percent', approachPct: 0.5 }
  const config = demo ? null : authConfig()
  let userId: string | undefined
  if (demo) initial.levels = await sampleLevels()
  else {
    const supabase = await serverSupabase()
    if (!supabase) redirect('/login')
    const { data: auth } = await supabase.auth.getUser()
    if (!auth.user) redirect('/login')
    userId = auth.user.id
    const [levels, templates, settings] = await Promise.all([
      supabase.from('levels').select('*').order('created_at'),
      supabase.from('level_templates').select('id,name,levels').order('name'),
      supabase.from('user_settings').select('distance_mode,approach_pct').maybeSingle(),
    ])
    if (levels.error || templates.error || settings.error) {
      return <main className="landing"><div className="panel">Could not load your workspace. Reload to retry.</div></main>
    }
    initial.levels = (levels.data as LevelRow[]).map(fromRow)
    initial.templates = templates.data
    initial.distanceMode = settings.data?.distance_mode === 'atr' ? 'atr' : 'percent'
    initial.approachPct = settings.data?.approach_pct ?? 0.5
  }
  return <Workspace key={screen} {...{ initial, screen, demo, config, userId, add }} catalog={instruments} />
}
