import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { PageHeader, Card } from '@/components/ui';
import ActionForm from '@/components/ActionForm';
import WorkTypesSection from '@/components/WorkTypesSection';
import { setDebtValidity } from '@/app/actions/rbr';

export const metadata = { title: 'Biaya & Pekerjaan' };

export default async function PekerjaanPage() {
  const me = await requireProfile(['admin_rt']);
  const supabase = await createClient();
  const { data: village } = await supabase.from('villages').select('debt_validity_days').eq('id', me.village_id).maybeSingle();
  const days = village?.debt_validity_days ?? 120;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Biaya & Pekerjaan" subtitle="Jenis pekerjaan, jumlah orang, ganti rugi, tarif selisih, dan masa berlaku utang." />

      <Card className="mb-5">
        <h2 className="text-lg font-bold text-biru">Masa berlaku utang balasan</h2>
        <p className="mt-1 text-[15px] text-[#4A5568]">Utang balasan yang belum dibalas melewati batas ini otomatis dikonversi menjadi <strong>ganti rugi</strong>. Saat ini: <strong>{days} hari</strong>.</p>
        <ActionForm action={setDebtValidity} submitLabel="Simpan masa berlaku" submitIcon="check">
          <div className="mt-2 max-w-xs">
            <label htmlFor="days" className="label">Masa berlaku (hari)</label>
            <input id="days" name="days" inputMode="numeric" pattern="[0-9]+" required defaultValue={days} className="input" />
            <span className="hint">7–3650 hari. Umumnya sekitar 120 hari (satu musim tanam).</span>
          </div>
        </ActionForm>
      </Card>

      <WorkTypesSection />
    </div>
  );
}
