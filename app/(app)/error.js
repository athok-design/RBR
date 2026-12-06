'use client';

export default function Error({ reset }) {
  return (
    <div className="mx-auto max-w-xl py-10 text-center">
      <h1 className="text-2xl font-bold">Halaman gagal dimuat</h1>
      <p className="mt-2 text-[#3D453D]">Periksa koneksi internet Anda, lalu coba lagi. Data yang sudah tersimpan tidak hilang.</p>
      <button onClick={() => reset()} className="mt-6 min-h-11 rounded-xl bg-biru px-5 font-semibold text-white">Coba lagi</button>
    </div>
  );
}
