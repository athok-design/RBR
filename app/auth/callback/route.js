import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

// Tautan dari email (konfirmasi akun / reset sandi) mendarat di sini.
export async function GET(request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next') || '/';
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/';

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${safeNext}`);
  }
  return NextResponse.redirect(`${origin}/masuk?pesan=tautan-kedaluwarsa`);
}
