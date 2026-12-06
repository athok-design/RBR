import Link from 'next/link';
import ActionForm from '@/components/ActionForm';
import { Notice } from '@/components/ui';
import { login } from '@/app/actions/auth';
import { PasswordInput } from '@/components/FormInputs';

export const metadata = { title: 'Masuk' };

export default async function MasukPage({ searchParams }) {
  const { pesan } = await searchParams;
  return (
    <>
      <h1 className="text-3xl font-extrabold text-biru">Masuk</h1>

      {pesan === 'tautan-kedaluwarsa' ? (
        <Notice tone="yellow" icon="alert" className="mt-4">Tautan sudah kedaluwarsa atau tidak valid. Silakan coba lagi.</Notice>
      ) : null}

      <div className="mt-5">
        <ActionForm action={login} submitLabel="Masuk" submitIcon="logout" buttonClassName="w-full">
          <div className="space-y-4">
            <div>
              <label htmlFor="identity" className="label">Username atau email</label>
              <input id="identity" name="identity" autoComplete="username" autoCapitalize="none" spellCheck={false} required className="input" />
            </div>
            <div>
              <label htmlFor="password" className="label">Kata sandi</label>
              <PasswordInput id="password" name="password" autoComplete="current-password" />
            </div>
          </div>
        </ActionForm>
        <div className="mt-4 flex flex-wrap justify-between gap-2 text-[15px]">
          <Link href="/lupa-sandi" className="font-semibold text-biru hover:underline">Lupa kata sandi?</Link>
          <span>
            Belum terdaftar? <Link href="/daftar" className="font-semibold text-biru hover:underline">Buat akun warga</Link>
          </span>
        </div>
      </div>

    </>
  );
}
