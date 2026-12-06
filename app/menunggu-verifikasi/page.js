import { redirect } from 'next/navigation';
import { getProfile, HOME_BY_ROLE } from '@/lib/session';
import { logout } from '@/app/actions/auth';
import { Notice } from '@/components/ui';
import { LogoMark, Wordmark } from '@/components/Illustrations';

export const metadata = { title: 'Menunggu verifikasi' };

export default async function MenungguVerifikasiPage() {
  const profile = await getProfile();
  if (!profile) redirect('/masuk');
  if (profile.status === 'active') redirect(HOME_BY_ROLE[profile.role]);
  const nonaktif = profile.status === 'inactive';
  return (
    <div className="min-h-dvh">
      <header className="bg-biru-tua text-white">
        <div className="mx-auto flex max-w-xl items-center gap-2.5 px-4 py-3">
          <LogoMark size={42} /> <Wordmark />
        </div>
      </header>
      <div className="mx-auto max-w-xl px-4 py-8">
        <h1 className="text-3xl font-bold">Halo, {profile.full_name}</h1>
        <Notice tone="yellow" icon="clock" className="mt-5" title={nonaktif ? 'Akun dinonaktifkan' : 'Menunggu verifikasi Admin'}>
          {nonaktif
            ? 'Akun Anda sedang tidak aktif. Hubungi Admin untuk informasi lebih lanjut.'
            : `Akun Anda terdaftar di ${profile.rt_name}, ${profile.village_name}. Admin akan memeriksa data Anda. Setelah diverifikasi, Anda dapat membuat dan mengikuti permintaan bantuan.`}
        </Notice>
        <form action={logout} className="mt-6">
          <button className="min-h-11 rounded-xl border-2 border-biru px-5 font-semibold text-biru hover:bg-biru-muda">Keluar</button>
        </form>
      </div>
    </div>
  );
}
