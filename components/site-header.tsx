'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { signOut } from '../app/login/actions'
import type { Instrument } from '../lib/workspace/model'
import { ShortcutHelp } from './shortcut-help'
import { UiIcon } from './ui-icon'
import { MarketStrip } from './market-strip'
import { TabUnderline } from './ui-motion'

const routes = [
  { path: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
  { path: '/board', label: 'Watch Board', icon: 'board' },
  { path: '/levels', label: 'Levels', icon: 'levels' },
  { path: '/stats', label: 'Stats', icon: 'stats' },
  { path: '/alerts', label: 'Alerts', icon: 'alerts' },
] as const

function applyTheme(theme: 'dark' | 'light') {
  const root = document.documentElement
  root.dataset.theme = theme
  const color = getComputedStyle(root).getPropertyValue('--bg').trim()
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
}

export function SiteHeader({ catalog }: { catalog: Pick<Instrument, 'symbol' | 'name'>[] }) {
  const pathname = usePathname()
  const router = useRouter()
  const privatePage = routes.some(route => pathname === route.path) || pathname.startsWith('/chart/') || pathname === '/status' || pathname === '/review' || pathname === '/settings'
  const demo = pathname.startsWith('/demo/')
  const mobileDashboard = pathname.endsWith('/dashboard')
  const prefix = privatePage ? '' : '/demo'
  const WorkspaceLink = privatePage ? Link : 'a'
  const search = useRef<HTMLDialogElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const term = query.trim().toUpperCase()
  const matches = catalog.filter(row => row.symbol.includes(term) || row.name.toUpperCase().includes(term)).slice(0, 8)

  function openSearch() {
    setQuery('')
    search.current?.showModal()
    searchInput.current?.focus()
  }

  useEffect(() => {
    try { applyTheme(localStorage.getItem('chart-whispers:theme') === 'light' ? 'light' : 'dark') } catch {}
    function shortcut(event: KeyboardEvent) {
      const target = event.target
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey || document.querySelector('dialog[open]') ||
        (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select')))) return
      event.preventDefault()
      openSearch()
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])

  useEffect(() => {
    if ((!demo && !privatePage) || pathname.endsWith('/review')) return
    function paste(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey) || event.altKey ||
        document.querySelector('dialog[open]') || event.defaultPrevented ||
        (event.target instanceof HTMLElement && event.target.closest('textarea,input,select,[contenteditable]'))) return
      event.preventDefault()
      router.push(prefix + '/review?paste=1')
    }
    window.addEventListener('keydown', paste)
    return () => window.removeEventListener('keydown', paste)
  }, [demo, privatePage, pathname, prefix, router])

  function toggleTheme() {
    const root = document.documentElement
    const theme = root.dataset.theme === 'light' ? 'dark' : 'light'
    applyTheme(theme)
    try { localStorage.setItem('chart-whispers:theme', theme) } catch {}
  }

  return <header className={'shell-header' + (mobileDashboard ? ' dashboard-header' : '')}>
    <div className="header-inner">
      <Link href="/" className="brand" aria-label="Chart Whispers home">
        <span className="brand-mark"><UiIcon name="logo" /></span>
        <span className="brand-name">Chart Whispers</span>
      </Link>
      {mobileDashboard && <h1 className="mobile-header-title">Near your levels</h1>}
      <nav aria-label="Workspace">{routes.map(route => {
        const href = prefix + route.path
        const active = href === pathname || (route.path === '/board' && pathname.startsWith(prefix + '/chart/')) ||
          (route.path === '/levels' && pathname === prefix + '/review')
        return <Link key={route.path} href={href} prefetch={false} aria-label={route.label} aria-current={active ? 'page' : undefined}
          onNavigate={event => {
            if (privatePage || navigator.onLine) return
            event.preventDefault()
            window.location.assign(href)
          }}>
          <span className="nav-icon"><UiIcon name={route.icon} /></span>
          <span className="nav-label">{route.label}</span>{route.icon === 'board' && <span className="nav-short">Board</span>}
          {active && <TabUnderline group="workspace-tab" />}
        </Link>
      })}</nav>
      <button type="button" className="search-trigger" aria-label="Search symbols" aria-keyshortcuts="/" aria-haspopup="dialog" onClick={openSearch}>
        <UiIcon name="search" /><span>Search symbol…</span><kbd>/</kbd>
      </button>
      <details className="account-menu"><summary aria-label="Account and appearance" title="Account and appearance"><UiIcon name="user" /></summary>
        <div className="account-popover">
          <button type="button" onClick={event => {
            event.currentTarget.closest('details')?.removeAttribute('open')
            document.querySelector<HTMLDialogElement>('#shortcut-guide')?.showModal()
          }}>Keyboard shortcuts</button>
          <Link href={prefix + '/settings'}>Settings</Link>
          <button type="button" aria-label="Toggle light or dark theme" onClick={toggleTheme}>Toggle theme</button>
          {privatePage ? <><Link href="/status">Market data status</Link><form action={signOut}><button>Sign out</button></form></> : <Link href="/login">Sign in</Link>}
        </div>
      </details>
      <ShortcutHelp />
      <dialog ref={search} className="search-dialog panel" aria-label="Search symbols" onClick={event => {
        if (event.target === search.current) search.current.close()
      }}>
        <div className="actions">
          <input ref={searchInput} aria-label="Symbol or company" placeholder="Search by symbol or company" value={query} onChange={event => setQuery(event.target.value)} />
          <button type="button" onClick={() => search.current?.close()}>Close</button>
        </div>
        <ul>{matches.map(row => <li key={row.symbol}>
          <WorkspaceLink href={prefix + '/chart/' + encodeURIComponent(row.symbol)} onClick={() => search.current?.close()}>
            <strong>{row.symbol}</strong><small>{row.name}</small>
          </WorkspaceLink>
        </li>)}</ul>
        {!matches.length && <p>No matching symbols.</p>}
      </dialog>
    </div>
    {(demo || privatePage) && <MarketStrip demo={demo} />}
  </header>
}
