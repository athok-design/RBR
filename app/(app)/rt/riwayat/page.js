import { requireProfile } from '@/lib/session';
import { REPORT_DONE } from '@/lib/labels';
import { createClient } from '@/lib/supabase/server';
import { ACT_SELECT, REPORT_SELECT, OB_SELECT } from '@/lib/queries';
import { PageHeader, SectionTitle, EmptyState } from '@/components/ui';
import { ActivityRow, ReportCard, ObligationCard } from '@/components/cards';

export const metadata = { title: 'Riwayat' };

export default async function RiwayatRtPage() {
  const me = await requireProfile(['admin_rt']);
  const supabase = await createClient();
  const [acts, obs, reps] = await Promise.all([
    supabase.from('activities').select(ACT_SELECT).in('status', ['completed', 'cancelled']).order('scheduled_at', { ascending: false }).limit(30),
    supabase.from('obligations').select(OB_SELECT.replace('activity:activities(', 'activity:activities!inner(').replace('request:requests(', 'request:requests!inner(')).order('created_at', { ascending: false }).limit(30),
    supabase.from('reports').select(REPORT_SELECT).in('status', REPORT_DONE).order('created_at', { ascending: false }).limit(30),
  ]);
  return (
    <>
      <PageHeader title="Riwayat kegiatan dan laporan" subtitle={me.rt_name} />
      <SectionTitle>Kegiatan selesai / dibatalkan</SectionTitle>
      {acts.data?.length ? <div className="space-y-3">{acts.data.map((a) => <ActivityRow key={a.id} a={a} />)}</div> : <EmptyState icon="history" title="Belum ada" />}
      <SectionTitle>Kewajiban balasan di RT</SectionTitle>
      {obs.data?.length ? <div className="space-y-3">{obs.data.map((o) => <ObligationCard key={o.id} o={o} meId={me.id} />)}</div> : <EmptyState icon="handshake" title="Belum ada" />}
      <SectionTitle>Laporan selesai / ditutup</SectionTitle>
      {reps.data?.length ? <div className="space-y-3">{reps.data.map((r) => <ReportCard key={r.id} r={r} />)}</div> : <EmptyState icon="report" title="Belum ada" />}
    </>
  );
}
