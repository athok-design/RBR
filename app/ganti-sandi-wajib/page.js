import { redirect } from 'next/navigation';
import { getProfile, HOME_BY_ROLE } from '@/lib/session';
import { PasswordInput } from '@/components/FormInputs';
import ActionForm from '@/components/ActionForm';
import { forcedPasswordChange, logout } from '@/app/actions/auth';
import { LogoMark, Wordmark } from '@/components/Illustrations';
import { Notice } from '@/components/ui';

export const metadata = { title: 'Buat kata sandi baru' };

// Dibuka otomatis saat login pertama setelah Admin mereset sandi warga.
export default async function GantiSandiWajibPage() {
  const profile = await getProfile();
  if (!profile) redirect('/masuk');
  if (!profile.must_change_password) redirect(HOME_BY_ROLE[profile.role] || '/');
  return (
    <div className="min-h-dvh">
      <header className="bg-biru-tua text-white">
        <div className="mx-auto flex max-w-xl items-center gap-2.5 px-4 py-3"><LogoMark size={42} /> <Wordmark /></div>
      </header>
      <div className="mx-auto max-w-xl px-4 py-8">
        <h1 className="text-3xl font-bold">Buat kata sandi baru</h1>
        <Notice tone="yellow" icon="info" className="mt-4">Admin baru saja mengatur ulang kata sandi Anda. Demi keamanan, buat kata sandi baru milik Anda sendiri sebelum melanjutkan.</Notice>
        <div className="mt-5 rounded-2xl border border-garis bg-white p-5 shadow-sm">
          <ActionForm action={forcedPasswordChange} submitLabel="Simpan kata sandi" buttonClassName="w-full">
            <div className="space-y-4">
              <div>
                <label htmlFor="password" className="label">Kata sandi baru</label>
                <PasswordInput id="password" name="password" minLength={8} autoComplete="new-password" />
              </div>
              <div>
                <label htmlFor="password2" className="label">Ulangi kata sandi</label>
                <PasswordInput id="password2" name="password2" minLength={8} autoComplete="new-password" />
              </div>
            </div>
          </ActionForm>
        </div>
        <form action={logout} className="mt-6">
          <button className="min-h-11 rounded-xl border-2 border-biru px-5 font-semibold text-biru hover:bg-biru-muda">Keluar</button>
        </form>
      </div>
    </div>
  );
}
