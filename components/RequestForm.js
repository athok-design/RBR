'use client';

import { useState } from 'react';
import Link from 'next/link';
import ActionForm from './ActionForm';
import Icon from './Icon';
import { todayWib, formatM2 } from '@/lib/format';

// Teks lokasi otomatis dari bidang sawah
export function fieldLocation(f) {
  return f ? [f.label, f.location_note, f.rt_name].filter(Boolean).join(', ') : '';
}

export default function RequestForm({ action, initial, workTypes = [], fields = [], published = false }) {
  const r = initial || {};
  const [wtId, setWtId] = useState(r.work_type_id || '');
  const wt = workTypes.find((w) => w.id === wtId);

  // Satu warga = satu sawah. Sistem otomatis memakai sawah terverifikasi; tidak ada pilihan bidang.
  const sawah = fields.find((f) => f.status === 'terverifikasi') || null;
  const belumVerif = !sawah && fields.length > 0;
  const belumPunya = fields.length === 0;
  const area = sawah ? Number(sawah.area_value) * (sawah.area_unit === 'ha' ? 10000 : 1) : 0;
  const [loc, setLoc] = useState(r.location || fieldLocation(sawah));

  function summary(fd) {
    if (fd.get('intent') !== 'publish' || published) return null;
    return (
      <dl className="grid gap-1">
        <div><dt className="inline font-semibold">Pekerjaan: </dt><dd className="inline">{workTypes.find((w) => w.id === fd.get('work_type_id'))?.name || '—'}</dd></div>
        <div><dt className="inline font-semibold">Lokasi: </dt><dd className="inline">{fd.get('location') || '—'}</dd></div>
        <div><dt className="inline font-semibold">Lahan dikerjakan: </dt><dd className="inline">seluruh {sawah?.label || 'sawah'} = {area > 0 ? area.toLocaleString('id-ID') : '—'} m²</dd></div>
        <div><dt className="inline font-semibold">Tenaga & tanggal: </dt><dd className="inline">{wt?.workers ?? '—'} orang · {fd.get('date_start')} jam {fd.get('work_time')} WIB</dd></div>
        <p className="mt-2 text-sm">Setelah terbit, warga satu desa dapat mendaftar membantu. Anda yang memilih peserta.</p>
      </dl>
    );
  }

  return (
    <ActionForm
      action={action}
      submitLabel={published ? 'Simpan perubahan' : 'Terbitkan'}
      submitIcon={published ? 'check' : 'upload'}
      submitName="intent"
      submitValue={published ? 'save' : 'publish'}
      confirm={summary}
      confirmLabel="Ya, terbitkan permintaan"
      extraButtons={
        published ? null : (
          <button type="submit" name="intent" value="draft" formNoValidate className="min-h-11 rounded-xl border-2 border-biru bg-white px-5 font-semibold text-biru hover:bg-biru-muda">
            Simpan sebagai draf
          </button>
        )
      }
    >
      <div className="space-y-5">
        <fieldset className="fieldset">
          <legend className="legend">Pekerjaan</legend>
          {workTypes.length ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {workTypes.map((w) => (
                <label key={w.id} className="choice">
                  <input type="radio" name="work_type_id" value={w.id} checked={wtId === w.id} onChange={() => setWtId(w.id)} required />
                  <span>{w.name} <span className="block text-sm font-normal text-[#59625A]">{w.workers} orang</span></span>
                </label>
              ))}
            </div>
          ) : (
            <p className="rounded-lg bg-oranye-muda px-3 py-2 text-[15px]">Belum ada jenis pekerjaan. Admin perlu menambahkannya terlebih dahulu.</p>
          )}
          {wt ? (
            <p className="mt-3 rounded-lg bg-biru-muda px-3 py-2 text-[15px]" aria-live="polite">
              Tenaga untuk <strong>{wt.name}</strong>: <strong>{wt.workers} orang</strong> <span className="text-sm">(ditetapkan Admin)</span>
            </p>
          ) : null}

          {/* Sawah otomatis (tanpa pilihan) */}
          {sawah ? (
            <p className="mt-4 rounded-lg bg-biru-muda px-3 py-2 text-[15px]">
              Sawah yang dikerjakan: <strong>seluruh {sawah.label} = {formatM2(sawah.area_m2 ?? area)}</strong>
              <span className="block text-sm">Bantuan selalu untuk seluruh bidang sawah Anda. Luas ini dibandingkan dengan sawah tiap pembantu untuk menghitung tarif selisih.</span>
            </p>
          ) : belumVerif ? (
            <p className="mt-4 rounded-lg bg-oranye-muda px-3 py-2 text-[15px]">Sawah Anda <strong>belum diverifikasi Admin</strong>. Permintaan bisa diterbitkan setelah Admin memverifikasi data sawah Anda di menu <Link href="/sawah" className="font-semibold text-biru underline">Data Sawah</Link>.</p>
          ) : (
            <p className="mt-4 rounded-lg bg-oranye-muda px-3 py-2 text-[15px]">Anda belum punya data sawah. Tambahkan dulu di menu <Link href="/sawah" className="font-semibold text-biru underline">Data Sawah</Link> agar permintaan bisa diterbitkan.</p>
          )}

          <div className="mt-4">
            <label htmlFor="location" className="label">Lokasi sawah</label>
            <input id="location" name="location" required maxLength={200} value={loc} onChange={(e) => setLoc(e.target.value)} className="input" />
            <span className="hint">Cukup patokan umum (mis. “sawah blok utara”). Hindari alamat rumah lengkap.</span>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="date_start" className="label">Tanggal kegiatan</label>
              <input id="date_start" name="date_start" type="date" min={todayWib()} required defaultValue={r.date_start || ''} className="input" />
            </div>
            <div>
              <label htmlFor="work_time" className="label">Jam mulai (WIB)</label>
              <input id="work_time" name="work_time" type="time" required defaultValue={(r.work_time || '07:00').slice(0, 5)} className="input" />
            </div>
          </div>
          <div className="mt-4">
            <label htmlFor="notes" className="label">Catatan untuk peserta (opsional)</label>
            <input id="notes" name="notes" maxLength={300} defaultValue={r.notes || ''} className="input" placeholder="Contoh: kumpul di rumah saya jam 06.30" />
          </div>
        </fieldset>

        <p className="flex gap-2 rounded-xl bg-biru-muda px-3 py-2 text-[15px]">
          <Icon name="info" className="shrink-0 text-biru" />
          <span>Setelah terbit, warga satu desa dapat mendaftar dan Anda menerima pesertanya — begitu lengkap, kegiatan otomatis terjadwal. Dengan menerbitkan, Anda <strong>bersedia membalas bantuan</strong> kepada warga yang membantu.</span>
        </p>
      </div>
    </ActionForm>
  );
}
