const CACHE = 'chart-whispers-shell-8'
const demoPages = new Set(['/demo/dashboard', '/demo/levels', '/demo/board', '/demo/alerts', '/demo/stats', '/demo/review', '/demo/settings'])
const publicPage = path => demoPages.has(path) || /^\/demo\/chart\/[^/]+$/.test(path)

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    await cache.addAll(['/offline.html', '/fonts/InterVariable.woff2'])
    await Promise.allSettled([...demoPages].map(async path => {
      const response = await fetch(path, { credentials: 'omit' })
      if (!response.ok || response.redirected) return
      const html = await response.clone().text()
      const assets = [...new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map(match => match[1]))]
      await cache.addAll(assets)
      await cache.put(path, response)
    }))
    await self.skipWaiting()
  })())
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter(key => key.startsWith('chart-whispers-shell-') && key !== CACHE).map(key => caches.delete(key)))
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE)
      try {
        const response = await fetch(request)
        if (publicPage(url.pathname) && response.ok && !response.redirected) {
          await cache.put(url.pathname, response.clone())
        }
        return response
      } catch {
        return (publicPage(url.pathname) && await cache.match(url.pathname)) ||
          await cache.match('/offline.html') || Response.error()
      }
    })())
  } else if (url.pathname.startsWith('/_next/static/') || url.pathname === '/fonts/InterVariable.woff2' || /^\/icon-(192|512)\.png$/.test(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE)
      const hit = await cache.match(request)
      if (hit) return hit
      const response = await fetch(request)
      if (response.ok) await cache.put(request, response.clone())
      return response
    })())
  }
})
