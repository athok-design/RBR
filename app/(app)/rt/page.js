import Link from 'next/link';
import { REPORT_OPEN } from '@/lib/labels';
import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { ACT_SELECT, REPORT_SELECT } from '@/lib/queries';
import { PageHeader, StatCard, SectionTitle, EmptyState } from '@/components/ui';
import { ActivityRow, ReportCard } from '@/components/cards';

export const metadata = { title: 'Ringkasan' };

export default async function RingkasanRtPage() {
  const me = await requireProfile(['admin_rt']);
  const supabase = await createClient();
  const [review, reports, pending, dash, rate] = await Promise.all([
    supabase.from('activities').select(ACT_SELECT).in('status', ['scheduled', 'in_progress', 'awaiting_completion_confirmation']).order('scheduled_at'),
    supabase.from('reports').select(REPORT_SELECT).in('status', REPORT_OPEN).order('created_at', { ascending: false }),
    supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'warga').eq('status', 'pending'),
    supabase.rpc('rbr_dashboard'),
    supabase.from('work_types').select('id, rate_amount').eq('is_active', true),
  ]);
  const baru = (reports.data || []).filter((r) => r.status === 'submitted').length;
  const perlu = review.data || [];

  return (
    <>
      <PageHeader title={`Admin · ${me.village_name}`} subtitle="Kegiatan terjadwal, verifikasi warga, dan laporan warga." />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard href="/rt/kegiatan" icon="calendar" label="Kegiatan terjadwal" value={perlu.length} hint="Sudah disepakati pemohon & peserta" />
        <StatCard href="/rt/laporan" icon="report" label="Laporan baru" value={baru} hint={`${reports.data?.length || 0} laporan sedang diproses`} />
        <StatCard href="/rt/warga" icon="users" label="Warga menunggu verifikasi" value={pending.count || 0} hint="Akun baru" />
        {(() => { const wt = rate.data || []; const tanpa = wt.filter((w) => w.rate_amount == null).length; return (
          <StatCard href="/rt/pekerjaan" icon="swap" label="Biaya & Pekerjaan" value={wt.length} hint={tanpa ? `${tanpa} pekerjaan belum ada tarif selisih` : 'Jumlah orang, ganti rugi & tarif selisih'} />
        ); })()}
      </div>

      <SectionTitle action={<Link href="/rt/kegiatan" className="font-semibold text-biru hover:underline">Semua kegiatan</Link>}>Kegiatan terjadwal</SectionTitle>
      {perlu.length ? <div className="space-y-3">{perlu.map((a) => <ActivityRow key={a.id} a={a} />)}</div> : <EmptyState icon="check" title="Tidak ada kegiatan terjadwal" />}

      <SectionTitle action={<Link href="/rt/laporan" className="font-semibold text-biru hover:underline">Semua laporan</Link>}>Laporan yang sedang diproses</SectionTitle>
      {reports.data?.length ? <div className="space-y-3">{reports.data.map((r) => <ReportCard key={r.id} r={r} />)}</div> : <EmptyState icon="report" title="Tidak ada laporan aktif" />}
      <p className="mt-6 text-sm text-[#59625A]">Hasil dan alasan dicatat; tidak ada sanksi otomatis.</p>
    </>
  );
}
