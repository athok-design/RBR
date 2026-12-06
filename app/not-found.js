import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-16 text-center">
      <p className="text-5xl font-extrabold text-biru">404</p>
      <h1 className="mt-2 text-2xl font-bold">Data tidak ditemukan</h1>
      <p className="mt-2 text-[#3D453D]">Halaman atau catatan ini tidak ada, atau Anda tidak memiliki akses untuk melihatnya.</p>
      <Link href="/" className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-biru px-5 font-semibold text-white">Kembali ke beranda</Link>
    </div>
  );
}
