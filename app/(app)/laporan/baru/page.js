import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { formatDate } from '@/lib/format';
import { REPORT_CATEGORY } from '@/lib/labels';
import { PageHeader, Notice } from '@/components/ui';
import ActionForm from '@/components/ActionForm';
import { createReport } from '@/app/actions/rbr';

export const metadata = { title: 'Buat laporan' };

export default async function BuatLaporanPage({ searchParams }) {
  const me = await requireProfile(['warga']);
  const { target } = await searchParams;
  const supabase = await createClient();

  // Pilihan catatan yang terkait dengan pelapor (divalidasi ulang di database)
  const [obs, parts, mineReq, myApps, myFields] = await Promise.all([
    supabase.from('obligations').select('id, obligor:profiles!obligations_obligor_id_fkey(full_name), recipient:profiles!obligations_recipient_id_fkey(full_name), activity:activities(request:requests(title))').or(`obligor_id.eq.${me.id},recipient_id.eq.${me.id}`).neq('status', 'fulfilled'),
    supabase.from('participants').select('activity:activities(id, scheduled_at, status, request:requests(title))').eq('user_id', me.id),
    supabase.from('requests').select('id, title, date_start, activities(id, scheduled_at, status)').eq('requester_id', me.id).neq('status', 'draft'),
    supabase.from('applications').select('request:requests(id, title, date_start)').eq('applicant_id', me.id).neq('status', 'withdrawn'),
    supabase.from('farm_fields').select('id, label, area_value, area_unit').eq('owner_id', me.id).eq('is_active', true),
  ]);

  const options = [];
  (obs.data || []).forEach((o) => options.push({ v: `obligation:${o.id}`, l: `Kewajiban: ${o.obligor?.full_name} → ${o.recipient?.full_name} (${o.activity?.request?.title})` }));
  (parts.data || []).forEach((p) => p.activity && options.push({ v: `activity:${p.activity.id}`, l: `Kegiatan: ${p.activity.request?.title} (${formatDate(p.activity.scheduled_at)})` }));
  (mineReq.data || []).forEach((r) => {
    const a = r.activities?.[0];
    if (a) options.push({ v: `activity:${a.id}`, l: `Kegiatan saya: ${r.title} (${formatDate(a.scheduled_at)})` });
    else options.push({ v: `request:${r.id}`, l: `Permintaan saya: ${r.title}` });
  });
  (myApps.data || []).forEach((i) => i.request && options.push({ v: `request:${i.request.id}`, l: `Permintaan: ${i.request.title} (${formatDate(i.request.date_start)})` }));
  (myFields.data || []).forEach((f) => options.push({ v: `field:${f.id}`, l: `Data sawah saya: ${f.label} (${Number(f.area_value).toLocaleString('id-ID')} ${f.area_unit})` }));
  options.push({ v: 'none', l: 'Tidak terkait kegiatan tertentu' });
  const uniq = [...new Map(options.map((o) => [o.v, o])).values()];
  if (target && !uniq.some((o) => o.v === target)) uniq.unshift({ v: target, l: 'Catatan yang dipilih' });

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back="/laporan" title="Buat laporan" subtitle="Tulis uraian faktual. Laporan dikirim ke Admin untuk diperiksa." />
      <div className="rounded-2xl border border-garis bg-white p-5 shadow-sm">
        <ActionForm
          action={createReport}
          submitLabel="Kirim ke Admin"
          submitIcon="upload"
          confirm="Laporan dan bukti (jika ada) akan dikirim ke Admin. Hanya pihak terkait dan petugas berwenang yang dapat melihatnya. Laporan bukan penetapan siapa yang salah."
          confirmLabel="Ya, kirim laporan"
        >
          <div className="space-y-5">
            <div>
              <label htmlFor="target" className="label">Terkait kegiatan / kewajiban</label>
              <select id="target" name="target" required defaultValue={target || ''} className="input">
                <option value="" disabled>Pilih catatan</option>
                {uniq.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
              </select>
            </div>
            <fieldset>
              <legend className="label">Jenis masalah</legend>
              <div className="grid gap-2">
                {Object.entries(REPORT_CATEGORY).map(([k, v]) => (
                  <label key={k} className="choice"><input type="radio" name="category" value={k} required /> {v}</label>
                ))}
              </div>
            </fieldset>
            <div>
              <label htmlFor="description" className="label">Uraian faktual</label>
              <textarea id="description" name="description" required minLength={10} maxLength={2000} rows={5} className="input" placeholder="Apa yang terjadi, kapan, dan apa yang Anda harapkan." />
              <span className="hint">Ceritakan fakta yang Anda alami. Hindari tuduhan.</span>
            </div>
            <div>
              <label htmlFor="evidence" className="label">Bukti (opsional, privat)</label>
              <input id="evidence" name="evidence" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="input py-2.5" />
              <span className="hint">JPG, PNG, WEBP, atau PDF · maksimal 5 MB. Hanya pihak terkait dan petugas berwenang yang dapat melihat.</span>
            </div>
          </div>
        </ActionForm>
      </div>
      <Notice tone="yellow" className="mt-4">Tidak bisa membalas bantuan? Anda bisa langsung memilih bayar ganti rugi (nominal dari Admin) di halaman kewajiban.</Notice>
    </div>
  );
}
