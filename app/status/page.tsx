import { redirect } from 'next/navigation'
import { serverSupabase } from '../../lib/db/server'
import { liveWorkspace } from '../../lib/workspace/server'

export const dynamic = 'force-dynamic'

const clock = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'medium' })

export default async function StatusPage() {
  const database = await serverSupabase()
  if (!(await database?.auth.getUser())?.data.user) redirect('/login')
  const live = await liveWorkspace().catch(() => null)
  let connectionError: string | undefined
  if (live?.angel && !live.angel.connected) {
    try { await live.angel.connect() }
    catch { connectionError = 'Angel One authentication or network connection failed.' }
  }
  const lastTick = live?.prices.lastTickAt
  const warnings = [
    ...(!live ? ['Market provider could not initialize.'] : []),
    ...(connectionError ? [connectionError] : []),
    ...(live?.angel?.masterStale ? ['Using a saved copy of the instrument master.'] : []),
    ...(live?.angel?.missingSymbols.length ? ['Unmapped symbols: ' + live.angel.missingSymbols.join(', ')] : []),
    ...(live?.prices.error ? [live.prices.error] : []),
  ]
  return <main className="shell">
    <section className="panel stack" aria-labelledby="provider-status">
      <h1 id="provider-status">Market data status</h1>
      <dl className="stack">
        <div><dt>Provider</dt><dd>{live?.angel || process.env.PRICE_PROVIDER === 'angel' ? 'Angel One SmartAPI' : 'Mock'}</dd></div>
        <div><dt>Connection</dt><dd>{live?.angel ? live.angel.connected ? 'Connected' : 'Disconnected' : live ? 'Mock ready' : 'Unavailable'}</dd></div>
        <div><dt>Last live tick</dt><dd>{lastTick ? clock.format(lastTick) + ' IST' : 'None received'}</dd></div>
        <div><dt>Cached symbols</dt><dd>{live?.prices.cachedSymbols ?? 0}</dd></div>
        <div><dt>Mapped instruments</dt><dd>{live?.angel?.instrumentCount ?? '—'}</dd></div>
        <div><dt>Chart stream</dt><dd>{live?.stream?.connected ? 'Connected' : 'Polling fallback'}</dd></div>
      </dl>
      {warnings.length ? <ul aria-label="Warnings and errors">{warnings.map(warning => <li key={warning}>{warning}</li>)}</ul> :
        <p>No recent connection errors.</p>}
    </section>
  </main>
}
