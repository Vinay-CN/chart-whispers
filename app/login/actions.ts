'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { serverSupabase } from '../../lib/db/server'

export async function sendLink(form: FormData) {
  const supabase = await serverSupabase()
  const origin = process.env.NEXT_PUBLIC_APP_URL || (await headers()).get('origin')
  const email = String(form.get('email') ?? '').trim()
  if (!supabase || !origin || !email) redirect('/login?status=error')
  const { error } = await supabase.auth.signInWithOtp({
    email, options: { emailRedirectTo: new URL('/auth/callback', origin).href, shouldCreateUser: false },
  })
  redirect(error ? '/login?status=error' : '/login?status=sent')
}

export async function signOut() {
  const supabase = await serverSupabase()
  await supabase?.auth.signOut({ scope: 'local' })
  redirect('/')
}
