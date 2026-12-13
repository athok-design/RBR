import { redirect } from 'next/navigation';
import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';

export const HOME_BY_ROLE = {
  warga: '/beranda',
  admin_rt: '/rt',
};

// Profil pengguna yang login (termasuk nama RT & desa). Di-cache per request.
export const getProfile = cache(async () => {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data } = await supabase.rpc('rbr_my_profile');
  return data ? { ...data, email: user.email } : null;
});

/**
 * Wajib login + akun aktif. Bila `roles` diisi, peran harus cocok;
 * jika tidak, pengguna diarahkan ke beranda perannya sendiri.
 * Pemeriksaan ini melengkapi RLS di database (bukan penggantinya).
 */
export async function requireProfile(roles) {
  const profile = await getProfile();
  if (!profile) redirect('/masuk');
  if (!['active', 'suspended'].includes(profile.status)) redirect('/menunggu-verifikasi');
  if (profile.must_change_password) redirect('/ganti-sandi-wajib');
  if (roles && !roles.includes(profile.role)) redirect(HOME_BY_ROLE[profile.role] || '/masuk');
  return profile;
}
