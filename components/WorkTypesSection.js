import { createClient } from '@/lib/supabase/server';
import { getWorkTypes } from '@/lib/warga';
import { Card, StatusBadge, EmptyState, Notice } from '@/components/ui';
import ActionForm from '@/components/ActionForm';
import Icon, { workIcon } from '@/components/Icon';
import { saveWorkType } from '@/app/actions/rbr';
import { formatRupiah } from '@/lib/format';
import { RATE_UNIT_LABEL } from '@/lib/labels';

const rateLabel = (w) => (w.rate_amount != null ? `${formatRupiah(w.rate_amount)} per ${w.rate_unit}` : 'tarif selisih belum diatur');

// Bagian "Jenis pekerjaan, jumlah orang, ganti rugi & tarif selisih" di menu Biaya & Pekerjaan (Admin)
export default async function WorkTypesSection() {
  const supabase = await createClient();
  const list = await getWorkTypes(supabase, { all: true });
  return (
    <>
      <Notice className="mb-4">Pekerjaan yang ditambahkan di sini otomatis muncul di formulir permintaan warga. <strong>Jumlah orang</strong> ditetapkan di sini (warga tidak bisa mengubahnya). <strong>Ganti rugi</strong> = uang yang dibayar warga bila tidak bisa membalas bantuan. <strong>Tarif selisih</strong> = tarif per satuan luas untuk menghitung selisih luas sawah pemohon vs pembantu — kini <strong>berbeda per jenis pekerjaan</strong> (mis. Semprot Rp1.000/ha, Tanam beda). Pekerjaan yang dinonaktifkan tidak muncul lagi, tetapi catatan lama tetap tersimpan.</Notice>

      <Card>
        <h2 className="text-lg font-bold text-biru">Tambah pekerjaan</h2>
        <ActionForm action={saveWorkType.bind(null, null, true)} submitLabel="Tambah pekerjaan" submitIcon="plus" resetOnSuccess>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="name" className="label">Nama pekerjaan</label>
              <input id="name" name="name" required minLength={2} maxLength={60} className="input" placeholder="Contoh: Semprot hama" />
            </div>
            <div>
              <label htmlFor="workers" className="label">Jumlah orang</label>
              <input id="workers" name="workers" type="number" required min={1} max={50} className="input" placeholder="Contoh: 7" />
            </div>
            <div>
              <label htmlFor="compensation" className="label">Ganti rugi (Rp)</label>
              <input id="compensation" name="compensation" required inputMode="numeric" pattern="[0-9.]+" className="input" placeholder="Contoh: 80000" />
            </div>
            <div className="grid grid-cols-[1fr_150px] gap-2">
              <div>
                <label htmlFor="rate_amount" className="label">Tarif selisih (Rp)</label>
                <input id="rate_amount" name="rate_amount" required inputMode="numeric" pattern="[0-9.]+" className="input" placeholder="Contoh: 1000" />
              </div>
              <div>
                <label htmlFor="rate_unit" className="label">Per</label>
                <select id="rate_unit" name="rate_unit" defaultValue="ha" className="input">
                  {Object.keys(RATE_UNIT_LABEL).map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              </div>
            </div>
          </div>
        </ActionForm>
      </Card>

      <h2 className="mb-3 mt-7 text-xl font-bold text-biru">Daftar pekerjaan ({list.length})</h2>
      {list.length ? (
        <ul className="space-y-3">
          {list.map((w) => (
            <li key={w.id} className="rounded-2xl border border-garis bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center gap-3">
                <span className="grid size-11 place-items-center rounded-xl bg-biru-muda text-biru"><Icon name={workIcon(w.name)} size={24} /></span>
                <p className="flex-1 text-lg font-bold">{w.name} <span className="block text-[15px] font-semibold text-oranye">{w.workers} orang · ganti rugi {formatRupiah(w.compensation)} · tarif selisih {rateLabel(w)}</span></p>
                <StatusBadge status={w.is_active ? { label: 'Tampil di warga', tone: 'green' } : { label: 'Nonaktif', tone: 'gray' }} />
              </div>
              <details className="mt-2">
                <summary className="min-h-11 cursor-pointer py-2 font-semibold text-biru">Ubah nama / jumlah orang / ganti rugi / tarif selisih / status</summary>
                <ActionForm action={saveWorkType.bind(null, w.id, w.is_active)} submitLabel="Simpan" submitIcon="check">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor={`n-${w.id}`} className="label">Nama pekerjaan</label>
                      <input id={`n-${w.id}`} name="name" required minLength={2} maxLength={60} defaultValue={w.name} className="input" />
                    </div>
                    <div>
                      <label htmlFor={`o-${w.id}`} className="label">Jumlah orang</label>
                      <input id={`o-${w.id}`} name="workers" type="number" required min={1} max={50} defaultValue={w.workers} className="input" />
                    </div>
                    <div>
                      <label htmlFor={`g-${w.id}`} className="label">Ganti rugi (Rp)</label>
                      <input id={`g-${w.id}`} name="compensation" required inputMode="numeric" pattern="[0-9.]+" defaultValue={Number(w.compensation)} className="input" />
                    </div>
                    <div className="grid grid-cols-[1fr_150px] gap-2">
                      <div>
                        <label htmlFor={`r-${w.id}`} className="label">Tarif selisih (Rp)</label>
                        <input id={`r-${w.id}`} name="rate_amount" required inputMode="numeric" pattern="[0-9.]+" defaultValue={w.rate_amount != null ? Number(w.rate_amount) : ''} className="input" placeholder="Contoh: 1000" />
                      </div>
                      <div>
                        <label htmlFor={`ru-${w.id}`} className="label">Per</label>
                        <select id={`ru-${w.id}`} name="rate_unit" defaultValue={w.rate_unit || 'ha'} className="input">
                          {Object.keys(RATE_UNIT_LABEL).map((k) => <option key={k} value={k}>{k}</option>)}
                        </select>
                      </div>
                    </div>
                  </div>
                  <span className="hint">Permintaan yang belum dijadwalkan ikut memakai jumlah orang terbaru. Tarif selisih baru tidak mengubah tagihan yang sudah tercatat.</span>
                </ActionForm>
                <div className="mt-2">
                  <ActionForm
                    action={saveWorkType.bind(null, w.id, !w.is_active)}
                    submitLabel={w.is_active ? 'Nonaktifkan' : 'Aktifkan kembali'}
                    submitIcon={w.is_active ? undefined : 'check'}
                    variant={w.is_active ? 'danger-outline' : 'secondary'}
                  >
                    <input type="hidden" name="name" value={w.name} />
                  </ActionForm>
                </div>
              </details>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon="clipboard" title="Belum ada jenis pekerjaan" />
      )}
    </>
  );
}
