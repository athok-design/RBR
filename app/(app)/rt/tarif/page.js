import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { formatDateTime, formatRupiah } from '@/lib/format';
import { RATE_UNIT_LABEL } from '@/lib/labels';
import { PageHeader, Card } from '@/components/ui';
import ActionForm from '@/components/ActionForm';
import RateInfo from '@/components/RateInfo';
import { setRate } from '@/app/actions/rbr';
import TabBar, { BIAYA_TABS } from '@/components/TabBar';

export const metadata = { title: 'Biaya & Pekerjaan' };

// Hanya ada satu tarif aktif. Mengubah tarif = menetapkan angka baru (tarif lama tersimpan di riwayat).
export default async function TarifPage() {
  await requireProfile(['admin_rt']);
  const supabase = await createClient();
  const { data: rates } = await supabase
    .from('adjustment_rates')
    .select('id, amount, unit, note, is_active, created_at, creator:profiles!adjustment_rates_created_by_fkey(full_name)')
    .order('created_at', { ascending: false })
    .limit(10);
  const active = rates?.find((r) => r.is_active);
  const lama = (rates || []).filter((r) => !r.is_active);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Biaya & Pekerjaan" subtitle="Tarif selisih sawah, jenis pekerjaan, jumlah orang, dan ganti rugi." />
      <TabBar tabs={BIAYA_TABS} active="/rt/tarif" />

      <Card>
        <p className="text-[15px] text-[#4A5568]">Tarif yang berlaku sekarang</p>
        <p className="mt-1 text-3xl font-bold text-biru">
          {active ? <>{formatRupiah(active.amount)} <span className="text-lg font-semibold">{RATE_UNIT_LABEL[active.unit]}</span></> : 'Belum ditetapkan'}
        </p>
        {active?.note ? <p className="mt-1 text-[15px]">{active.note}</p> : null}

        <details className="mt-4 rounded-xl border border-garis p-3" open={!active}>
          <summary className="min-h-11 cursor-pointer content-center font-semibold text-biru">{active ? 'Ubah tarif' : 'Tetapkan tarif'}</summary>
          <p className="text-[15px] text-[#4A5568]">Tarif baru langsung berlaku. Tarif selisih yang sudah tercatat tetap memakai tarif lamanya.</p>
          <ActionForm action={setRate} submitLabel="Simpan tarif" submitIcon="check" resetOnSuccess
            confirm="Tarif ini langsung berlaku untuk perhitungan tarif selisih berikutnya dan ditampilkan ke semua warga."
            confirmLabel="Ya, simpan tarif">
            <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_220px]">
              <div>
                <label htmlFor="amount" className="label">Nominal (Rp)</label>
                <input id="amount" name="amount" required inputMode="numeric" pattern="[0-9.]+" className="input" placeholder="Contoh: 500000" />
              </div>
              <div>
                <label htmlFor="unit" className="label">Satuan tarif</label>
                <select id="unit" name="unit" defaultValue={active?.unit || 'ha'} className="input">
                  {Object.entries(RATE_UNIT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
            </div>
          </ActionForm>
        </details>
      </Card>

      <div className="mt-5"><RateInfo rate={active} /></div>

      {lama.length ? (
        <details className="mt-4 rounded-2xl border border-garis bg-white p-4">
          <summary className="min-h-11 cursor-pointer content-center font-semibold text-[#4A5568]">Tarif sebelumnya ({lama.length})</summary>
          <ul className="divide-y divide-garis">
            {lama.map((r) => (
              <li key={r.id} className="py-2.5 text-[15px]">
                <strong>{formatRupiah(r.amount)}</strong> {RATE_UNIT_LABEL[r.unit]}
                <span className="block text-sm text-[#4A5568]">{r.creator?.full_name} · {formatDateTime(r.created_at)}{r.note ? ` · ${r.note}` : ''}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
