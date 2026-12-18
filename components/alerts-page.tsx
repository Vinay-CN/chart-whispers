import { redirect } from 'next/navigation'
import { serverSupabase } from '../lib/db/server'
import { formatPrice } from './market-format'

type Entry = {
  id: string; kind: string; price: number; fired_at: string; delivery_status: string
  levels: { symbol: string; label: string | null } | null
}

const when = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })

export async function AlertsPage({ demo }: { demo: boolean }) {
  let entries: Entry[] = []
  let unavailable = false
  if (!demo) {
    const supabase = await serverSupabase()
    if (!supabase || !(await supabase.auth.getUser()).data.user) redirect('/login')
    const result = await supabase.from('alert_events')
      .select('id, kind, price, fired_at, delivery_status, levels(symbol, label)')
      .order('fired_at', { ascending: false }).limit(100)
    unavailable = !!result.error
    entries = (result.data ?? []) as unknown as Entry[]
  }

  return <main className="shell stack">
    {demo && <p className="demo-note">Demo mode · Approximate prices</p>}
    <h1>Alerts</h1>
    {unavailable ? <p className="panel" role="status">Alert history is unavailable.</p>
      : entries.length === 0 ? <p className="panel">{demo ? 'The demo has no alert history.' : 'No alerts yet.'}</p>
      : <ul className="dashboard-list">{entries.map(entry =>
        <li className="panel page-head" key={entry.id}>
          <div><strong>{entry.levels?.symbol ?? 'Level'} {entry.levels?.label}</strong>
            <small>{when.format(new Date(entry.fired_at))} IST</small></div>
          <span>{formatPrice(entry.price)} <span className="chip">{entry.kind}</span> <span className="chip">{entry.delivery_status}</span></span>
        </li>)}</ul>}
  </main>
}
