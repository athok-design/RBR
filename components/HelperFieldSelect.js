'use client';

import Link from 'next/link';
import TarifEstimate from '@/components/TarifEstimate';
import { formatM2 } from '@/lib/format';

// Satu warga = satu sawah. Pembantu otomatis memakai sawah terverifikasinya; tidak ada pilihan.
// Komponen ini hanya menampilkan sawah yang dipakai + perkiraan tarif selisih.
export default function HelperFieldSelect({ fields, sawahPemohon, rate, pemohon }) {
  const sawah = (fields || []).find((f) => f.status === 'terverifikasi') || null;

  if (!fields?.length) {
    return (
      <p className="mt-3 rounded-lg bg-oranye-muda px-3 py-2 text-[15px]">
        Anda belum punya data sawah. <Link href="/sawah" className="font-semibold text-biru underline">Tambahkan sawah dulu</Link> agar bisa membantu.
      </p>
    );
  }
  if (!sawah) {
    return (
      <p className="mt-3 rounded-lg bg-oranye-muda px-3 py-2 text-[15px]">
        Sawah Anda <strong>belum diverifikasi Admin</strong>, jadi belum bisa dipakai untuk mendaftar. Tunggu verifikasi di menu <Link href="/sawah" className="font-semibold text-biru underline">Data Sawah</Link>.
      </p>
    );
  }
  return (
    <div className="mt-3 space-y-3">
      <p className="rounded-lg bg-biru-muda px-3 py-2 text-[15px]">
        Sawah Anda yang dibantu balik: <strong>{sawah.label} · {formatM2(sawah.area_m2)}</strong>
        <span className="block text-sm">Saat Anda nanti membuat permintaan bantuan, {pemohon} otomatis ikut sebagai peserta balasan.</span>
      </p>
      <TarifEstimate sawahPemohon={sawahPemohon} sawahPembantu={sawah} rate={rate} pemohon={pemohon} pembantu="Anda" />
    </div>
  );
}
