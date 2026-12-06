import Link from 'next/link';
import ActionForm from '@/components/ActionForm';
import { Notice } from '@/components/ui';
import { forgotPassword } from '@/app/actions/auth';

export const metadata = { title: 'Lupa kata sandi' };

export default function LupaSandiPage() {
  return (
    <>
      <Link href="/masuk" className="mb-2 inline-flex min-h-11 items-center font-semibold text-biru hover:underline">← Kembali ke Masuk</Link>
      <h1 className="text-3xl font-extrabold text-biru">Lupa kata sandi</h1>
      <Notice className="mt-4"><strong>Warga:</strong> akun warga tidak memakai email. Datangi atau hubungi Admin desa — Admin akan membuatkan kata sandi baru setelah memastikan identitas Anda.</Notice>
      <h2 className="mt-6 text-lg font-bold">Khusus Admin</h2>
      <p className="mt-1 text-[#3D453D]">Masukkan email Admin. Kami kirim tautan untuk membuat kata sandi baru.</p>
      <div className="mt-4">
        <ActionForm action={forgotPassword} submitLabel="Kirim tautan" submitIcon="upload" buttonClassName="w-full">
          <label htmlFor="email" className="label">Email Admin</label>
          <input id="email" name="email" type="email" required autoComplete="email" className="input" />
        </ActionForm>
      </div>
    </>
  );
}
