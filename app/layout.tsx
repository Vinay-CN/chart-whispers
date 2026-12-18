import type { Metadata, Viewport } from 'next'
import './globals.css'
import { ServiceWorker } from '../components/service-worker'
import { SiteHeader } from '../components/site-header'

export const metadata: Metadata = {
  title: 'Chart Whispers',
  description: 'Keep your chart levels together across devices.',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Chart Whispers' },
  icons: { apple: '/icon-192.png', icon: '/icon-192.png' },
}

export const viewport: Viewport = { themeColor: '#0c1421' }

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body><SiteHeader />{children}<ServiceWorker /></body>
    </html>
  )
}
