import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

// Tautan dari email (konfirmasi akun / reset sandi) mendarat di sini.
// Mendukung dua format tautan Supabase: ?code=... (PKCE) dan ?token_hash=...&type=... (OTP),
// supaya tautan lupa sandi tetap berfungsi apa pun format template email yang dipakai.
export async function GET(request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type');
  const next = searchParams.get('next') || '/';
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/';

  const supabase = await createClient();
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${safeNext}`);
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(`${origin}${safeNext}`);
  }
  return NextResponse.redirect(`${origin}/masuk?pesan=tautan-kedaluwarsa`);
}
