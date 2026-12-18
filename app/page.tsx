import Link from 'next/link'
import { redirect } from 'next/navigation'
import { serverSupabase } from '../lib/db/server'

export const dynamic = 'force-dynamic'

export default async function Home() {
  const supabase = await serverSupabase()
  const account = await supabase?.auth.getUser()
  if (account?.data.user) redirect('/dashboard')

  return <main className="landing">
    <div className="hero">
      <h1>Keep your chart levels in sight.</h1>
      <p>Save your NSE F&O levels, see which symbols are closest, and compare their charts. The demo includes sample levels and simulated prices.</p>
      <div className="actions"><Link className="primary" href="/demo/dashboard">Try demo mode</Link>
        <Link className="button" href="/login">Sign in</Link></div>
    </div>
  </main>
}
