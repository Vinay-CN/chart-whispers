'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { signOut } from '../app/login/actions'

const routes = [
  { path: '/dashboard', label: 'Dashboard' },
  { path: '/board', label: 'Watch Board' },
  { path: '/levels', label: 'Levels' },
  { path: '/alerts', label: 'Alerts' },
] as const

export function SiteHeader() {
  const pathname = usePathname()
  // Private workspace pages validate authentication before rendering.
  const privatePage = routes.some(route => pathname === route.path) || pathname.startsWith('/chart/')
  const prefix = privatePage ? '' : '/demo'
  const WorkspaceLink = privatePage ? Link : 'a'

  useEffect(() => {
    try { document.documentElement.dataset.theme = localStorage.getItem('chart-whispers:theme') ?? '' } catch {}
  }, [])

  function toggleTheme() {
    const root = document.documentElement
    const dark = root.dataset.theme === 'dark'
    root.dataset.theme = dark ? 'light' : 'dark'
    try { localStorage.setItem('chart-whispers:theme', root.dataset.theme) } catch {}
  }

  return <header className="shell-header"><div className="header-inner">
    <Link href="/" className="brand">Chart Whispers</Link>
    <nav aria-label="Workspace">
      {routes.map(route => {
        const href = prefix + route.path
        const active = href === pathname || (route.path === '/board' && pathname.startsWith(prefix + '/chart/'))
        return <WorkspaceLink key={route.path} href={href} aria-current={active ? 'page' : undefined}>{route.label}</WorkspaceLink>
      })}
    </nav>
    <div className="actions">
      <button aria-label="Toggle light or dark theme" title="Toggle light or dark theme" onClick={toggleTheme}>Theme</button>
      {privatePage && <form action={signOut}><button>Sign out</button></form>}
      {!privatePage && pathname !== '/' && pathname !== '/login' && <Link className="quiet" href="/login">Sign in</Link>}
    </div>
  </div></header>
}
