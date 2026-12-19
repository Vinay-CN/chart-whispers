import type { ReactNode } from 'react'

const paths = {
  logo: <path d="m3 15 5-5 4 3 7-7"/>,
  dashboard: <><path d="m3 11 9-8 9 8M5 10v10h14V10"/></>,
  board: <><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></>,
  levels: <path d="M3 6h18M3 12h18M3 18h18"/>,
  stats: <path d="M4 4v16h16M8 15v2m5-6v6m5-10v10"/>,
  alerts: <path d="M9 20a3.5 3.5 0 0 0 6 0M4 17h16l-2-3V9a6 6 0 0 0-12 0v5z"/>,
  search: <><circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/></>,
  chevron: <path d="m6 9 6 6 6-6"/>,
  filters: <><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2" fill="var(--card)"/><circle cx="15" cy="17" r="2" fill="var(--card)"/></>,
  add: <path d="M5 12h14M12 5v14"/>,
  grip: <path d="M9 5h.1M15 5h.1M9 12h.1M15 12h.1M9 19h.1M15 19h.1" strokeWidth="3"/>,
  user: <><circle cx="12" cy="8" r="3"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/></>,
} satisfies Record<string, ReactNode>

export function UiIcon({ name }: { name: keyof typeof paths }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}
