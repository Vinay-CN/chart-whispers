import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Chart Whispers', short_name: 'Chart Whispers', description: 'Track NSE F&O price levels.',
    id: '/', start_url: '/demo/dashboard', scope: '/', display: 'standalone',
    background_color: '#0c1421', theme_color: '#0c1421',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
