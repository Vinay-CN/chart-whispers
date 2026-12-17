import Link from 'next/link'

export default function Home() {
  return <main className="landing">
    <div className="hero">
      <p className="brand">Chart Whispers</p>
      <h1>Keep your chart levels in sight.</h1>
      <p>Save your NSE F&O levels and see which symbols are closest.</p>
      <div className="actions"><Link className="primary" href="/demo/dashboard">Open demo</Link>
        <Link className="button" href="/login">Sign in</Link></div>
    </div>
  </main>
}
