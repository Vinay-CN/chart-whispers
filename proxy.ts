import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request })
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key || !request.cookies.getAll().some(cookie => cookie.name.startsWith('sb-'))) return response
  const client = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(items) {
        for (const { name, value } of items) request.cookies.set(name, value)
        response = NextResponse.next({ request })
        for (const { name, value, options } of items) response.cookies.set(name, value, options)
      },
    },
  })
  await client.auth.getUser()
  return response
}

export const config = { matcher: ['/', '/dashboard', '/levels', '/review', '/board', '/alerts', '/stats', '/chart/:path*', '/api/market', '/api/board-oi', '/api/backtest', '/api/market-stream', '/status', '/settings'] }
