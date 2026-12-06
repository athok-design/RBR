// Konfigurasi Supabase. Nilai bawaan = proyek "rakyat-bantu-rakyat".
// Publishable key memang aman dipakai di browser (akses dibatasi RLS).
// Untuk proyek lain, isi .env.local (lihat .env.example).
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://ldpsahndlyanlfqkagun.supabase.co';
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_6Ylnu1W3ptdNjGHEyEXmCA_kZmyHDA0';

// URL publik foto profil (bucket "foto-profil")
export function avatarUrl(path) {
  return path ? `${SUPABASE_URL}/storage/v1/object/public/foto-profil/${path}` : null;
}
