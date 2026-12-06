import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { REPORT_SELECT } from '@/lib/queries';
import { PageHeader, EmptyState, ButtonLink, Notice } from '@/components/ui';
import { ReportCard } from '@/components/cards';

export const metadata = { title: 'Laporan' };

export default async function LaporanPage() {
  const me = await requireProfile(['warga']);
  const supabase = await createClient();
  // RLS: hanya laporan yang dibuat atau terkait dengan pengguna
  const { data } = await supabase.from('reports').select(REPORT_SELECT + ', reporter_id').order('created_at', { ascending: false }).limit(50);
  const mine = (data || []).filter((r) => r.reporter_id === me.id);
  const terkait = (data || []).filter((r) => r.reporter_id !== me.id);
  return (
    <>
      <PageHeader title="Laporan" subtitle="Sampaikan ketidaksesuaian data, kondisi sakit, atau kewajiban yang belum dipenuhi." action={<ButtonLink href="/laporan/baru" icon="plus">Buat laporan</ButtonLink>} />
      <Notice className="mb-5">Laporan diperiksa Admin terlebih dahulu. Admin mencatat hasil mediasi dan alasannya. Tidak ada sanksi atau denda otomatis.</Notice>
      <h2 className="mb-2 text-xl font-bold">Laporan saya</h2>
      {mine.length ? <div className="space-y-3">{mine.map((r) => <ReportCard key={r.id} r={r} />)}</div> : <EmptyState icon="report" title="Belum ada laporan" />}
      {terkait.length ? (
        <>
          <h2 className="mb-2 mt-6 text-xl font-bold">Laporan yang melibatkan saya</h2>
          <div className="space-y-3">{terkait.map((r) => <ReportCard key={r.id} r={r} />)}</div>
        </>
      ) : null}
    </>
  );
}
