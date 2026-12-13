import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getWilayah } from '@/lib/wilayah';
import { getWorkTypes } from '@/lib/warga';
import RegisterForm from '@/components/RegisterForm';
import RateInfo from '@/components/RateInfo';

export const metadata = { title: 'Registrasi warga' };

export default async function DaftarPage() {
  const supabase = await createClient();
  const [wilayah, workTypes, { data: village }] = await Promise.all([
    getWilayah(supabase),
    getWorkTypes(supabase).catch(() => []),
    supabase.from('villages').select('name').limit(1).maybeSingle(),
  ]);

  return (
    <>
      <h1 className="text-3xl font-extrabold text-biru">Buat akun warga</h1>
      <p className="mt-1 text-[#3D453D]">{village?.name}. Akun akan diverifikasi Admin sebelum dapat dipakai. Data sawah ditambahkan setelah masuk, di menu Data Sawah.</p>
      <div className="mt-5"><RateInfo rates={workTypes} /></div>
      <div className="mt-5"><RegisterForm wilayah={wilayah} /></div>
      <p className="mt-5 text-center">
        Sudah punya akun? <Link href="/masuk" className="font-semibold text-biru hover:underline">Masuk</Link>
      </p>
    </>
  );
}
