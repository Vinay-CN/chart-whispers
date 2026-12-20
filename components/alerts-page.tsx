import { redirect } from 'next/navigation'
import { serverSupabase } from '../lib/db/server'
import { workspaceActivity, workspaceAlerts, type Activity } from '../lib/workspace/activity'
import { sampleLevels } from '../lib/workspace/server'
import { formatPrice } from './market-format'

const when = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })

export async function AlertsPage({ demo }: { demo: boolean }) {
  let entries: Activity['alerts']
  if (demo) {
    entries = (await workspaceActivity(null, await sampleLevels())).alerts
  } else {
    const supabase = await serverSupabase()
    if (!supabase || !(await supabase.auth.getUser()).data.user) redirect('/login')
    entries = await workspaceAlerts(supabase, 100, Date.now())
  }

  return <main className="shell stack">
    <h1>Alerts</h1>
    {demo && <p className="muted">Example alerts</p>}
    {!entries ? <p className="panel" role="status">Alert history is unavailable.</p>
      : entries.length === 0 ? <p className="panel">No alerts yet.</p>
      : <ul className="dashboard-list">{entries.map(entry =>
        <li className="panel page-head" key={entry.id}>
          <div><strong>{entry.symbol}{entry.label && ' · ' + entry.label}</strong>
            <small>{when.format(entry.at)} IST</small></div>
          <span>{formatPrice(entry.price)} <span className="chip">{entry.kind}</span></span>
        </li>)}</ul>}
  </main>
}
