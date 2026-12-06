import { redirect } from 'next/navigation';
import { PasswordInput } from '@/components/FormInputs';
import ActionForm from '@/components/ActionForm';
import { resetPassword } from '@/app/actions/auth';
import { createClient } from '@/lib/supabase/server';

export const metadata = { title: 'Kata sandi baru' };

// Dibuka dari tautan email (sesi pemulihan sudah aktif lewat /auth/callback)
export default async function ResetSandiPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/masuk?pesan=tautan-kedaluwarsa');
  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <h1 className="text-3xl font-bold">Buat kata sandi baru</h1>
      <div className="mt-6 rounded-2xl border border-garis bg-white p-5 shadow-sm">
        <ActionForm action={resetPassword} submitLabel="Simpan kata sandi" buttonClassName="w-full">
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
    </div>
  );
}
