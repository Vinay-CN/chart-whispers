import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

export function authConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  return url && key ? { url, key } : null
}

export async function serverSupabase() {
  const config = authConfig()
  if (!config) return null
  const jar = await cookies()
  return createServerClient(config.url, config.key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll(items) {
        try {
          for (const { name, value, options } of items) jar.set(name, value, options)
        } catch {
          // Server components can read cookies. Route handlers and actions can write them.
        }
      },
    },
  })
}
