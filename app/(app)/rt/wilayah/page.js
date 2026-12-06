import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { getWilayah } from '@/lib/wilayah';
import { PageHeader, Card, Notice, EmptyState } from '@/components/ui';
import ActionForm from '@/components/ActionForm';
import Icon from '@/components/Icon';
import { saveHamlet, saveRt, deleteWilayah } from '@/app/actions/rbr';

export const metadata = { title: 'Dusun, RW & RT' };

export default async function WilayahPage() {
  const me = await requireProfile(['admin_rt']);
  const supabase = await createClient();
  const wilayah = await getWilayah(supabase);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Dusun, RW & RT" subtitle={`Alamat warga dan lokasi sawah di ${me.village_name} dipilih dari daftar ini.`} />
      <Notice className="mb-4">Dusun, RW, dan RT yang ditambahkan langsung muncul di formulir pendaftaran warga dan data sawah. Setiap RT wajib punya nomor RW. Dusun/RT yang sudah dipakai tidak dapat dihapus — cukup ubah nama atau RW-nya.</Notice>

      <Card>
        <h2 className="text-lg font-bold text-biru">Tambah dusun</h2>
        <ActionForm action={saveHamlet.bind(null, null)} submitLabel="Tambah dusun" submitIcon="plus" resetOnSuccess>
          <label htmlFor="dusun-baru" className="label mt-3">Nama dusun</label>
          <input id="dusun-baru" name="name" required minLength={2} maxLength={60} className="input" placeholder="Contoh: Dusun Sumurlaban" />
        </ActionForm>
      </Card>

      <h2 className="mb-3 mt-7 text-xl font-bold text-biru">Daftar dusun ({wilayah.length})</h2>
      {wilayah.length ? (
        <div className="space-y-4">
          {wilayah.map((h) => (
            <Card key={h.id}>
              <div className="flex flex-wrap items-center gap-3">
                <span className="grid size-11 place-items-center rounded-xl bg-biru-muda text-biru"><Icon name="map" size={22} /></span>
                <p className="flex-1 text-lg font-bold">{h.name}</p>
                <span className="text-sm text-[#59625A]">{h.rws.filter(Boolean).length} RW · {h.rts.length} RT</span>
              </div>

              <ul className="mt-3 divide-y divide-garis rounded-xl border border-garis">
                {h.rts.map((rt) => (
                  <li key={rt.id} className="px-3 py-2">
                    <details>
                      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 font-semibold">
                        <span>{rt.label}{!rt.rw ? <span className="ml-2 text-sm font-normal text-oranye">RW belum diisi</span> : null}</span> <span className="text-sm font-normal text-biru">Ubah</span>
                      </summary>
                      <ActionForm action={saveRt.bind(null, rt.id)} submitLabel="Simpan RT" submitIcon="check">
                        <input type="hidden" name="hamlet_id" value={h.id} />
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label htmlFor={`rt-${rt.id}`} className="label">Nama RT</label>
                            <input id={`rt-${rt.id}`} name="name" required maxLength={40} defaultValue={rt.name} className="input" />
                          </div>
                          <div>
                            <label htmlFor={`rw-${rt.id}`} className="label">Nomor RW</label>
                            <input id={`rw-${rt.id}`} name="rw" required maxLength={10} defaultValue={rt.rw || ''} className="input" placeholder="Contoh: 02" />
                          </div>
                        </div>
                      </ActionForm>
                      <div className="mt-2">
                        <ActionForm action={deleteWilayah.bind(null, 'rt', rt.id)} submitLabel="Hapus RT" variant="danger-outline"
                          confirm={`${rt.label} (${h.name}) akan dihapus. Hanya bisa bila belum dipakai warga, sawah, atau permintaan.`} confirmLabel="Ya, hapus" />
                      </div>
                    </details>
                  </li>
                ))}
                {!h.rts.length ? <li className="px-3 py-3 text-[#59625A]">Belum ada RT di dusun ini.</li> : null}
              </ul>

              <ActionForm action={saveRt.bind(null, null)} submitLabel="Tambah RT" submitIcon="plus" resetOnSuccess className="mt-3">
                <input type="hidden" name="hamlet_id" value={h.id} />
                <p className="label">Tambah RT di {h.name}</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor={`rt-baru-${h.id}`} className="text-sm font-semibold text-[#4A5568]">Nama RT</label>
                    <input id={`rt-baru-${h.id}`} name="name" required maxLength={40} className="input" placeholder="Contoh: RT 03" />
                  </div>
                  <div>
                    <label htmlFor={`rw-baru-${h.id}`} className="text-sm font-semibold text-[#4A5568]">Nomor RW</label>
                    <input id={`rw-baru-${h.id}`} name="rw" required maxLength={10} className="input" placeholder="Contoh: 02" />
                  </div>
                </div>
              </ActionForm>

              <details className="mt-3 border-t border-garis pt-2">
                <summary className="min-h-11 cursor-pointer py-2 font-semibold text-biru">Ubah / hapus dusun</summary>
                <ActionForm action={saveHamlet.bind(null, h.id)} submitLabel="Simpan nama dusun" submitIcon="check">
                  <label htmlFor={`d-${h.id}`} className="label">Nama dusun</label>
                  <input id={`d-${h.id}`} name="name" required minLength={2} maxLength={60} defaultValue={h.name} className="input" />
                </ActionForm>
                <div className="mt-2">
                  <ActionForm action={deleteWilayah.bind(null, 'dusun', h.id)} submitLabel="Hapus dusun" variant="danger-outline"
                    confirm={`${h.name} akan dihapus. Hanya bisa bila sudah tidak punya RT.`} confirmLabel="Ya, hapus" />
                </div>
              </details>
            </Card>
          ))}
        </div>
      ) : (
        <EmptyState icon="map" title="Belum ada dusun" />
      )}
    </div>
  );
}
