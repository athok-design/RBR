'use client';

import { useState } from 'react';
import Link from 'next/link';
import TarifEstimate from '@/components/TarifEstimate';
import { formatM2 } from '@/lib/format';

// Pembantu memilih sawahnya sendiri (yang nanti dibantu balik oleh pemohon),
// sekaligus melihat perkiraan tarif selisih. Hanya sawah yang sudah DIVERIFIKASI Admin
// yang bisa dipilih, agar data luas tidak asal.
export default function HelperFieldSelect({ fields, sawahPemohon, rate, pemohon, defaultField = '' }) {
  const verified = (fields || []).filter((f) => f.status === 'terverifikasi');
  const [fieldId, setFieldId] = useState(defaultField || (verified.length === 1 ? verified[0].id : ''));

  if (!fields?.length) {
    return (
      <p className="mt-3 rounded-lg bg-oranye-muda px-3 py-2 text-[15px]">
        Anda belum punya data sawah. <Link href="/sawah" className="font-semibold text-biru underline">Tambahkan sawah dulu</Link> agar bisa membantu.
      </p>
    );
  }
  if (!verified.length) {
    return (
      <p className="mt-3 rounded-lg bg-oranye-muda px-3 py-2 text-[15px]">
        Sawah Anda <strong>belum diverifikasi Admin</strong>, jadi belum bisa dipakai untuk mendaftar. Tunggu Admin memverifikasi data sawah Anda di menu <Link href="/sawah" className="font-semibold text-biru underline">Data Sawah</Link>.
      </p>
    );
  }
  const dipilih = verified.find((f) => f.id === fieldId);
  return (
    <div className="mt-3 space-y-3">
      <div>
        <label htmlFor="field_id" className="label">Sawah saya yang dibantu balik</label>
        <select id="field_id" name="field_id" required value={fieldId} onChange={(e) => setFieldId(e.target.value)} className="input">
          <option value="" disabled>Pilih sawah</option>
          {verified.map((f) => <option key={f.id} value={f.id}>{f.label} · {formatM2(f.area_m2)}</option>)}
        </select>
      </div>
      <span className="hint">Balasannya: saat Anda nanti membuat permintaan bantuan, {pemohon} otomatis ikut sebagai peserta balasan di sawah Anda.</span>
      <TarifEstimate sawahPemohon={sawahPemohon} sawahPembantu={dipilih} rate={rate} pemohon={pemohon} pembantu="Anda" />
    </div>
  );
}
