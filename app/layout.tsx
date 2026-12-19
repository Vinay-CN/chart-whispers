import type { Metadata, Viewport } from 'next'
import './globals.css'
import { ServiceWorker } from '../components/service-worker'
import { SiteHeader } from '../components/site-header'
import { WorkspaceMotion } from '../components/ui-motion'
import { instruments } from '../lib/workspace/server'

const searchCatalog = instruments.map(({ symbol, name }) => ({ symbol, name }))

export const metadata: Metadata = {
  title: 'Chart Whispers',
  description: 'Keep your chart levels together across devices.',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Chart Whispers' },
  icons: { apple: '/icon-192.png', icon: '/icon-192.png' },
}

export const viewport: Viewport = { themeColor: '#0B0C0E' }

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="dark">
      <body>
        <WorkspaceMotion>
          <SiteHeader catalog={searchCatalog} />
          {children}
        </WorkspaceMotion>
        <footer className="site-credit">
          <a href="https://www.tradingview.com/">Charts by TradingView</a>
          <span>TradingView Lightweight Charts™ · © 2025 TradingView, Inc.</span>
        </footer>
        <ServiceWorker />
      </body>
    </html>
  )
}
