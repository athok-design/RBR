import { requireProfile } from '@/lib/session';
import TabBar, { WARGA_SAWAH_TABS } from '@/components/TabBar';
import { createClient } from '@/lib/supabase/server';
import { formatDate, formatM2 } from '@/lib/format';
import { PageHeader, StatusBadge, EmptyState, Notice } from '@/components/ui';
import ActionForm from '@/components/ActionForm';
import Avatar from '@/components/Avatar';
import WaButton, { formatWa } from '@/components/WaButton';
import { setWargaStatus, resetWargaPassword, adminUpdateWarga, adminDeleteWarga } from '@/app/actions/rbr';
import WilayahSelect from '@/components/WilayahSelect';
import { getWilayah } from '@/lib/wilayah';

export const metadata = { title: 'Data warga' };

const STATUS = { pending: { label: 'Menunggu verifikasi', tone: 'yellow' }, active: { label: 'Aktif', tone: 'green' }, suspended: { label: 'Ditangguhkan', tone: 'red' }, inactive: { label: 'Nonaktif', tone: 'gray' } };

export default async function WargaRtPage() {
  const me = await requireProfile(['admin_rt']);
  const supabase = await createClient();
  // Daftar warga + NIK lewat fungsi khusus Admin (NIK tidak terbuka di tabel)
  const { data } = await supabase.rpc('rbr_admin_warga');
  const list = data || [];
  const { data: farm } = list.length
    ? await supabase.from('farm_fields').select('owner_id, area_m2, status').eq('is_active', true).in('owner_id', list.map((w) => w.id))
    : { data: [] };
  const farmOf = (uid) => (farm || []).filter((f) => f.owner_id === uid);
  const { data: marks } = list.length
    ? await supabase.from('attendance_marks').select('user_id, present, status').in('user_id', list.map((w) => w.id))
    : { data: [] };
  const absOf = (uid) => (marks || []).filter((m) => m.user_id === uid && !m.present && m.status !== 'overturned').length;
  const wonOf = (uid) => (marks || []).filter((m) => m.user_id === uid && m.status === 'overturned').length;
  const menunggu = list.filter((w) => w.status === 'pending').length;
  const wilayah = await getWilayah(supabase);

  return (
    <>
      <PageHeader title="Warga & Sawah" subtitle={`${list.length} warga${menunggu ? ` · ${menunggu} menunggu verifikasi` : ''}`} />
      <TabBar tabs={WARGA_SAWAH_TABS} active="/rt/warga" />
      <Notice className="mb-4">Cocokkan <strong>nama dan NIK</strong> dengan data kependudukan desa sebelum menekan <strong>Verifikasi</strong>.</Notice>
      {list.length ? (
        <ul className="grid gap-3 md:grid-cols-2">
          {list.map((w) => {
            const f = farmOf(w.id);
            return (
              <li key={w.id} className="rounded-2xl border border-garis bg-white p-4 shadow-sm">
                <div className="flex items-start gap-3">
                  <Avatar name={w.full_name} path={w.avatar_path} size={48} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="text-lg font-bold leading-snug">{w.full_name}</p>
                      <StatusBadge status={STATUS[w.status]} />
                    </div>
                    <p className="font-mono text-[15px] tracking-wide">NIK {w.nik}</p>
                    <p className="text-sm text-[#59625A]">@{w.username} · daftar {formatDate(w.created_at)}</p>
                    <p className="text-sm">Alamat: {[w.hamlet_name, w.rt_name].filter(Boolean).join(', ') || '—'}</p>
                    {w.phone ? <p className="text-sm">WA: {formatWa(w.phone)}</p> : null}
                    <p className="text-sm">
                      Sawah: {f.length ? `${f.length} bidang · ${formatM2(f.reduce((n, x) => n + Number(x.area_m2), 0))}` : 'belum diisi'}
                    </p>
                    {absOf(w.id) || wonOf(w.id) ? (
                      <p className="text-sm">Catatan kehadiran: ditandai tidak hadir {absOf(w.id)}&times;{wonOf(w.id) ? `, sanggahan diterima ${wonOf(w.id)}\u00d7` : ''}</p>
                    ) : null}
                    {w.phone ? <div className="mt-2"><WaButton phone={w.phone} name={w.full_name} small text={`Halo ${w.full_name}, saya Admin aplikasi Rakyat Bantu Rakyat ${me.village_name}.`} /></div> : null}
                  </div>
                </div>

                {w.status === 'pending' ? (
                  <ActionForm action={setWargaStatus.bind(null, w.id, 'active')} submitLabel="Verifikasi" submitIcon="check" buttonClassName="w-full sm:w-auto" />
                ) : null}
                <details className="mt-3 border-t border-garis pt-2">
                  <summary className="min-h-11 cursor-pointer py-2 font-semibold text-biru">Atur akun</summary>

                  <ActionForm action={adminUpdateWarga.bind(null, w.id)} submitLabel="Simpan data warga" submitIcon="check">
                    <p className="font-semibold">Ubah data warga</p>
                    <div className="mt-2 grid gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor={`nm-${w.id}`} className="label">Nama lengkap</label>
                        <input id={`nm-${w.id}`} name="full_name" required minLength={2} maxLength={80} defaultValue={w.full_name} className="input" />
                      </div>
                      <div>
                        <label htmlFor={`nik-${w.id}`} className="label">NIK</label>
                        <input id={`nik-${w.id}`} name="nik" required inputMode="numeric" pattern="[0-9 ]{16,20}" defaultValue={w.nik} className="input" />
                      </div>
                      <div>
                        <label htmlFor={`wa-${w.id}`} className="label">Nomor WhatsApp</label>
                        <input id={`wa-${w.id}`} name="phone" required inputMode="tel" defaultValue={w.phone ? `0${String(w.phone).replace(/^62/, '')}` : ''} className="input" />
                      </div>
                      <div>
                        <label htmlFor={`al-${w.id}`} className="label">Alamat (opsional)</label>
                        <input id={`al-${w.id}`} name="address" maxLength={200} defaultValue={w.address || ''} className="input" />
                      </div>
                    </div>
                    <div className="mt-3">
                      <WilayahSelect wilayah={wilayah} name="rt_id" idPrefix={`wl-${w.id}`} label="Tempat tinggal" defaultRt={w.rt_id || ''} />
                    </div>
                  </ActionForm>

                  {w.status !== 'pending' ? (
                    <div className="mt-4 border-t border-garis pt-3">
                      <ActionForm action={resetWargaPassword.bind(null, w.id)} submitLabel="Simpan sandi baru" submitIcon="check" resetOnSuccess
                        confirm={`Kata sandi ${w.full_name} akan diganti dan ia keluar dari semua perangkat. Sampaikan sandi baru langsung kepadanya.`}
                        confirmLabel="Ya, ganti sandi">
                        <label htmlFor={`pw-${w.id}`} className="label">Atur ulang kata sandi (warga lupa sandi)</label>
                        <input id={`pw-${w.id}`} name="password" type="text" required minLength={8} autoComplete="off" className="input" placeholder="Minimal 8 karakter" />
                      </ActionForm>
                    </div>
                  ) : null}

                  <div className="mt-4 space-y-3 border-t border-garis pt-3">
                    {w.status === 'active' ? (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <ActionForm action={setWargaStatus.bind(null, w.id, 'suspended')} submitLabel="Tangguhkan akun" variant="danger-outline" className="[&>div]:mt-0"
                          confirm={`${w.full_name} tetap bisa masuk dan menyelesaikan utang/pembayaran, tapi tidak bisa membuat permintaan atau mendaftar membantu sampai dipulihkan.`} confirmLabel="Ya, tangguhkan">
                          <label htmlFor={`sr-${w.id}`} className="label">Alasan menangguhkan</label>
                          <input id={`sr-${w.id}`} name="reason" required maxLength={200} className="input" placeholder="Contoh: berulang kali tidak membalas" />
                        </ActionForm>
                        <ActionForm action={setWargaStatus.bind(null, w.id, 'inactive')} submitLabel="Nonaktifkan akun" variant="danger-outline" className="[&>div]:mt-0"
                          confirm={`${w.full_name} tidak dapat memakai aplikasi sama sekali sampai diaktifkan kembali. Catatan lamanya tetap tersimpan.`} confirmLabel="Ya, nonaktifkan">
                          <label htmlFor={`ir-${w.id}`} className="label">Alasan menonaktifkan</label>
                          <input id={`ir-${w.id}`} name="reason" required maxLength={200} className="input" />
                        </ActionForm>
                      </div>
                    ) : w.status === 'suspended' ? (
                      <ActionForm action={setWargaStatus.bind(null, w.id, 'active')} submitLabel="Pulihkan akun (cabut penangguhan)" submitIcon="check" variant="secondary" className="[&>div]:mt-0" />
                    ) : w.status === 'inactive' ? (
                      <ActionForm action={setWargaStatus.bind(null, w.id, 'active')} submitLabel="Aktifkan kembali" submitIcon="check" variant="secondary" className="[&>div]:mt-0" />
                    ) : null}
                    <ActionForm action={adminDeleteWarga.bind(null, w.id, w.avatar_path || null)} submitLabel="Hapus akun warga" variant="danger" className="[&>div]:mt-0"
                      confirm={`Akun ${w.full_name} beserta SEMUA datanya (sawah, permintaan, kegiatan, kewajiban, laporan) akan dihapus permanen dan tidak dapat dikembalikan.`}
                      confirmLabel="Ya, hapus permanen" />
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon="users" title="Belum ada warga terdaftar" />
      )}
    </>
  );
}
