import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { ACT_SELECT, OB_SELECT } from '@/lib/queries';
import { PageHeader, EmptyState, SectionTitle } from '@/components/ui';
import { ActivityRow, ObligationCard } from '@/components/cards';

export const metadata = { title: 'Riwayat' };

export default async function RiwayatPage() {
  const me = await requireProfile(['warga']);
  const supabase = await createClient();
  const [acts, obs] = await Promise.all([
    // RLS: hanya kegiatan di mana pengguna adalah pemohon atau peserta
    supabase.from('activities').select(ACT_SELECT).in('status', ['completed', 'cancelled']).order('scheduled_at', { ascending: false }).limit(30),
    supabase.from('obligations').select(OB_SELECT).or(`obligor_id.eq.${me.id},recipient_id.eq.${me.id}`).eq('status', 'fulfilled').order('fulfilled_at', { ascending: false }).limit(30),
  ]);
  return (
    <>
      <PageHeader title="Riwayat" subtitle="Kegiatan gotong royong dan kewajiban yang sudah selesai." />
      <SectionTitle>Kegiatan</SectionTitle>
      {acts.data?.length ? <div className="space-y-3">{acts.data.map((a) => <ActivityRow key={a.id} a={a} />)}</div> : <EmptyState icon="history" title="Belum ada kegiatan selesai" />}
      <SectionTitle>Kewajiban terpenuhi</SectionTitle>
      {obs.data?.length ? <div className="space-y-3">{obs.data.map((o) => <ObligationCard key={o.id} o={o} meId={me.id} />)}</div> : <EmptyState icon="handshake" title="Belum ada kewajiban terpenuhi" />}
    </>
  );
}
