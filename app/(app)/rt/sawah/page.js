import { requireProfile } from '@/lib/session';
import TabBar, { WARGA_SAWAH_TABS } from '@/components/TabBar';
import { createClient } from '@/lib/supabase/server';
import { formatDateTime, formatM2 } from '@/lib/format';
import { FIELD_STATUS, statusOf } from '@/lib/labels';
import { PageHeader, EmptyState, Notice, StatusBadge } from '@/components/ui';
import ActionForm from '@/components/ActionForm';
import Icon from '@/components/Icon';
import { adminUpdateField, adminDeleteField, verifyField } from '@/app/actions/rbr';

export const metadata = { title: 'Data sawah warga' };


export default async function SawahAdminPage() {
  await requireProfile(['admin_rt']);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('farm_fields')
    .select('*, owner:profiles!farm_fields_owner_id_fkey(full_name, rt:rt_units(name:label)), rt:rt_units(name:label, hamlet:hamlets(name))')
    .eq('is_active', true)
    .order('updated_at', { ascending: false })
    .limit(100);

  return (
    <>
      <PageHeader title="Warga & Sawah" subtitle="Daftar bidang sawah warga. Klik Ubah untuk mengoreksi atau menghapus." />
      <TabBar tabs={WARGA_SAWAH_TABS} active="/rt/sawah" />
      {error ? <Notice tone="red" icon="alert" className="mb-4">Data sawah gagal dimuat. Muat ulang halaman; bila masih gagal, hubungi pengelola aplikasi.</Notice> : null}
      {data?.length ? (
        <ul className="grid gap-4 lg:grid-cols-2">
          {data.map((x) => (
            <li key={x.id} className="rounded-2xl border border-garis bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="font-bold text-biru">{x.owner?.full_name} <span className="font-normal text-[#4A5568]">· {x.owner?.rt?.name}</span></p>
                <StatusBadge status={statusOf(FIELD_STATUS, x.status)} />
              </div>
              <details className="group">
                <summary className="mt-1 flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                  <span className="text-[15px]">{x.label}: <strong>{Number(x.area_value).toLocaleString('id-ID')} {x.area_unit}</strong>{x.area_unit !== 'm²' ? ` = ${formatM2(x.area_m2)}` : ''}</span>
                  <span className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-garis px-3 text-sm font-semibold text-biru hover:bg-biru-muda group-open:hidden">
                    <Icon name="pencil" size={16} /> Ubah
                  </span>
                  <span className="hidden min-h-9 shrink-0 items-center rounded-lg border border-garis px-3 text-sm font-semibold text-[#4A5568] hover:bg-[#EEF0EC] group-open:inline-flex">Batal</span>
                </summary>
                <ActionForm action={adminUpdateField.bind(null, x.id)} submitLabel="Simpan" submitIcon="check" className="[&>div]:mt-2">
                  <div className="mt-2 grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor={`lb-${x.id}`} className="label">Nama bidang</label>
                      <input id={`lb-${x.id}`} name="label" required maxLength={60} defaultValue={x.label} className="input" />
                    </div>
                    <div className="grid grid-cols-[1fr_110px] gap-2">
                      <div>
                        <label htmlFor={`area-${x.id}`} className="label">Luas</label>
                        <input id={`area-${x.id}`} name="area" required inputMode="decimal" pattern="[0-9]+([.,][0-9]+)?" defaultValue={Number(x.area_value)} className="input" />
                      </div>
                      <div>
                        <label htmlFor={`un-${x.id}`} className="label">Satuan</label>
                        <select id={`un-${x.id}`} name="unit" defaultValue={x.area_unit} className="input"><option value="m²">m²</option><option value="ha">ha</option></select>
                      </div>
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor={`lc-${x.id}`} className="label">Keterangan lokasi</label>
                      <input id={`lc-${x.id}`} name="location" maxLength={200} defaultValue={x.location_note || ''} className="input" />
                    </div>
                  </div>
                </ActionForm>
                <ActionForm action={adminDeleteField.bind(null, x.id)} submitLabel="Hapus sawah ini" variant="danger-outline" className="[&>div]:mt-3"
                  confirm={`Bidang ${x.label} milik ${x.owner?.full_name} akan dihapus permanen. Sawah yang masih dipakai di permintaan/kewajiban tidak bisa dihapus.`}
                  confirmLabel="Ya, hapus permanen" />
              </details>

              {x.status !== 'terverifikasi' ? (
                <div className="mt-3 rounded-xl border-2 border-[#BFE3C4] bg-[#F1FAF2] p-3">
                  <p className="text-[15px] font-bold text-ok-tua">Verifikasi luas sawah</p>
                  <p className="mt-0.5 text-sm text-[#3D453D]">Cocokkan luas <strong>{Number(x.area_value).toLocaleString('id-ID')} {x.area_unit}</strong> dengan kondisi/berkas sebenarnya. Setelah diverifikasi, sawah ini baru bisa dipakai warga untuk membuat permintaan dan sebagai balasan.</p>
                  <ActionForm action={verifyField.bind(null, x.id)} submitLabel="Verifikasi — luas sudah benar" submitIcon="check" submitName="status" submitValue="terverifikasi"
                    confirm={`Anda menyatakan luas ${x.label} = ${Number(x.area_value).toLocaleString('id-ID')} ${x.area_unit} sudah sesuai kenyataan. Sawah ini akan bisa dipakai warga.`}
                    confirmLabel="Ya, verifikasi" className="[&>div]:mt-2">
                    <label htmlFor={`vnote-${x.id}`} className="label mt-2">Catatan (opsional)</label>
                    <input id={`vnote-${x.id}`} name="note" maxLength={200} className="input" placeholder="Mis. sudah dicek ke berkas desa" />
                  </ActionForm>
                  <p className="mt-2 text-sm text-[#59625A]">Kalau luasnya salah, tekan <strong>Ubah</strong> di atas untuk mengoreksi dulu, lalu verifikasi.</p>
                </div>
              ) : (
                <div className="mt-3 rounded-xl border border-[#BFE3C4] bg-[#F1FAF2] p-3">
                  <p className="text-sm font-semibold text-ok-tua">&#10003; Terverifikasi{x.verified_at ? ` · ${formatDateTime(x.verified_at)}` : ''}</p>
                  <details className="mt-1">
                    <summary className="min-h-9 cursor-pointer content-center text-sm font-semibold text-merah">Batalkan verifikasi</summary>
                    <ActionForm action={verifyField.bind(null, x.id)} submitLabel="Tandai perlu diperiksa ulang" variant="danger-outline" submitName="status" submitValue="belum_diverifikasi"
                      confirm={`Verifikasi ${x.label} dibatalkan. Selama belum diverifikasi lagi, warga tidak bisa memakai sawah ini untuk permintaan atau balasan baru.`}
                      confirmLabel="Ya, batalkan" className="[&>div]:mt-2">
                      <label htmlFor={`unote-${x.id}`} className="label mt-2">Alasan (opsional)</label>
                      <input id={`unote-${x.id}`} name="note" maxLength={200} className="input" />
                    </ActionForm>
                  </details>
                </div>
              )}
              <p className="mt-1 text-sm text-[#4A5568]">Lokasi: {x.rt?.hamlet?.name} · {x.rt?.name}{x.location_note ? ` · ${x.location_note}` : ''}</p>
              <p className="text-xs text-[#59625A]">Diperbarui {formatDateTime(x.updated_at)}</p>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon="sprout" title="Tidak ada data sawah pada daftar ini" />
      )}
      <Notice tone="gray" className="mt-5">Luas bidang sawah yang dipilih warga di permintaan/pendaftaran dipakai untuk menghitung tarif selisih. Koreksi luas tidak mengubah tarif yang sudah tercatat.</Notice>
    </>
  );
}
