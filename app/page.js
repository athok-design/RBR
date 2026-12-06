import { redirect } from 'next/navigation';
import { getProfile, HOME_BY_ROLE } from '@/lib/session';

// Setelah login, arahkan ke beranda sesuai peran tersimpan & tervalidasi
export default async function Home() {
  const profile = await getProfile();
  if (!profile) redirect('/masuk');
  if (profile.status !== 'active') redirect('/menunggu-verifikasi');
  redirect(HOME_BY_ROLE[profile.role] || '/masuk');
}
