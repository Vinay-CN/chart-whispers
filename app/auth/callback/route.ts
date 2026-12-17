import { NextResponse, type NextRequest } from 'next/server'
import { serverSupabase } from '../../../lib/db/server'

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code')
  const tokenHash = request.nextUrl.searchParams.get('token_hash')
  const supabase = await serverSupabase()
  if (supabase && (code || tokenHash)) {
    const { error } = code
      ? await supabase.auth.exchangeCodeForSession(code)
      : await supabase.auth.verifyOtp({ type: 'email', token_hash: tokenHash! })
    if (!error) return NextResponse.redirect(new URL('/dashboard', request.url))
  }
  return NextResponse.redirect(new URL('/login?status=invalid', request.url))
}
