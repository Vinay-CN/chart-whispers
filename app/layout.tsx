import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Chart Whispers',
  description: 'Keep your chart levels together across devices.',
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
