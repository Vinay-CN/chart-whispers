import Link from 'next/link'
import { authConfig } from '../../lib/db/server'
import { sendLink } from './actions'

export default async function Login({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams
  return <main className="landing">
    <div className="panel login">
      <Link href="/">Chart Whispers</Link>
      <h1>Sign in</h1>
      {authConfig() ? <form action={sendLink} className="stack">
        <label>Email address<input type="email" name="email" autoComplete="email" required /></label>
        <button className="primary">Send magic link</button>
      </form> : <p>Sign-in is unavailable on this deployment. The demo is ready to use.</p>}
      {status && <p role="status">{status === 'sent' ? 'Check your email for your sign-in link.' :
        status === 'invalid' ? 'That link is expired or invalid. Request a new one.' : 'Could not send a link. Try again shortly.'}</p>}
      <Link href="/demo/dashboard">Try demo mode</Link>
    </div>
  </main>
}
