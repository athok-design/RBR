import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { getWilayah } from '@/lib/wilayah';
import { formatDateTime, formatM2 } from '@/lib/format';
import { PageHeader, Card, EmptyState, Notice, ButtonLink, StatusBadge } from '@/components/ui';
import { FIELD_STATUS, statusOf } from '@/lib/labels';
import { ColorIcon } from '@/components/Illustrations';
import FieldForm from '@/components/FieldForm';
import ActionForm from '@/components/ActionForm';
import { saveField, deactivateField } from '@/app/actions/rbr';

export const metadata = { title: 'Data sawah' };

const HIST = {
  dibuat_saat_registrasi: 'Dibuat saat registrasi',
  ditambahkan: 'Ditambahkan',
  diubah_warga: 'Diubah oleh pemilik',
  dikoreksi_admin: 'Dikoreksi Admin',
  status_terverifikasi: 'Diverifikasi Admin',
  status_dalam_pemeriksaan: 'Dalam pemeriksaan',
  status_belum_diverifikasi: 'Dikembalikan ke belum diverifikasi',
  dilaporkan: 'Dilaporkan tidak sesuai',
  dinonaktifkan_warga: 'Dinonaktifkan pemilik',
};

export default async function SawahPage() {
  const me = await requireProfile(['warga']);
  const supabase = await createClient();
  const [wilayah, { data: fields }] = await Promise.all([
    getWilayah(supabase),
    supabase
      .from('farm_fields')
      .select('*, rt:rt_units(name:label, hamlet:hamlets(name)), farm_field_history(id, action, note, old_data, new_data, created_at, actor:profiles!farm_field_history_actor_id_fkey(full_name))')
      .eq('owner_id', me.id)
      .eq('is_active', true)
      .order('created_at'),
  ]);
  const total = (fields || []).reduce((n, f) => n + Number(f.area_m2), 0);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Data sawah saya" subtitle={`Total ${formatM2(total)} · ${fields?.length || 0} bidang`} />
      <Notice className="mb-5">
        Setiap warga memiliki <strong>satu data sawah</strong>. Sawah harus <strong>diverifikasi Admin</strong> sebelum bisa dipakai membuat permintaan atau mendaftar membantu. Luasnya dipakai untuk menghitung <strong>tarif selisih</strong>. Bantuan selalu untuk <strong>seluruh bidang sawah</strong>, tidak separuh.
      </Notice>

      {fields?.length ? (
        <div className="space-y-4">
          {fields.map((f) => (
            <Card key={f.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex gap-3">
                  <ColorIcon name="tractor" size={48} />
                  <div>
                    <p className="flex flex-wrap items-center gap-2 text-lg font-bold text-biru">{f.label} <StatusBadge status={statusOf(FIELD_STATUS, f.status)} /></p>
                    <p className="text-[15px]">{Number(f.area_value).toLocaleString('id-ID')} {f.area_unit}{f.area_unit !== 'm²' ? <span className="text-[#59625A]"> = {formatM2(f.area_m2)}</span> : null}</p>
                    <p className="text-sm text-[#4A5568]">{f.rt?.hamlet?.name} · {f.rt?.name}{f.location_note ? ` · ${f.location_note}` : ''}</p>
                  </div>
                </div>
              </div>
              {f.status_note ? <p className="mt-2 rounded-lg bg-latar px-2 py-1 text-sm">Catatan Admin: {f.status_note}</p> : null}

              <details className="mt-3">
                <summary className="min-h-11 cursor-pointer content-center font-semibold text-biru">Ubah data bidang ini</summary>
                <FieldForm action={saveField.bind(null, f.id)} wilayah={wilayah} field={f} />
                <div className="mt-4 border-t border-garis pt-3">
                  <ActionForm action={deactivateField.bind(null, f.id)} submitLabel="Nonaktifkan bidang ini" variant="danger-outline"
                    confirm="Bidang sawah tidak lagi tampil di profil. Riwayat dan kesepakatan lama tetap tersimpan." confirmLabel="Ya, nonaktifkan" />
                </div>
              </details>

              <details className="mt-1">
                <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold text-[#4A5568]">Riwayat perubahan ({f.farm_field_history?.length || 0})</summary>
                <ol className="space-y-1.5 text-sm">
                  {(f.farm_field_history || []).sort((a, b) => b.created_at.localeCompare(a.created_at)).map((h) => (
                    <li key={h.id} className="rounded-lg bg-latar px-2 py-1">
                      <strong>{HIST[h.action] || h.action}</strong>
                      {h.old_data?.luas && h.new_data?.luas ? ` — ${h.old_data.luas} ${h.old_data.satuan} → ${h.new_data.luas} ${h.new_data.satuan}` : ''}
                      {h.note ? ` — “${h.note}”` : ''}
                      <span className="block text-xs text-[#59625A]">{h.actor?.full_name || 'Sistem'} · {formatDateTime(h.created_at)}</span>
                    </li>
                  ))}
                </ol>
              </details>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState icon="sprout" title="Belum ada data sawah">Tambahkan bidang sawah yang Anda miliki atau kelola.</EmptyState>
      )}

      {fields?.length ? null : (
        <Card className="mt-5">
          <h2 className="text-lg font-bold text-biru">Tambah data sawah</h2>
          <p className="mb-1 mt-1 text-[15px] text-[#4A5568]">Setiap warga mengisi satu data sawah. Setelah ditambahkan, data menunggu verifikasi Admin.</p>
          <FieldForm action={saveField.bind(null, null)} wilayah={wilayah} submitLabel="Simpan data sawah" />
        </Card>
      )}

      <div className="mt-5">
        <ButtonLink href="/laporan/baru" variant="ghost" icon="report">Laporkan ketidaksesuaian data sawah/warga</ButtonLink>
      </div>
    </div>
  );
}
