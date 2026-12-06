import Link from 'next/link';
import { REPORT_OPEN, REPORT_DONE } from '@/lib/labels';
import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { REPORT_SELECT } from '@/lib/queries';
import { Notice, PageHeader, EmptyState } from '@/components/ui';
import { ReportCard } from '@/components/cards';

export const metadata = { title: 'Laporan warga' };

const FILTERS = {
  aktif: { label: 'Perlu ditangani', statuses: REPORT_OPEN },
  selesai: { label: 'Selesai', statuses: REPORT_DONE },
};

export default async function LaporanRtPage({ searchParams }) {
  const me = await requireProfile(['admin_rt']);
  const sp = await searchParams;
  const f = FILTERS[sp.f] ? sp.f : 'aktif';
  const supabase = await createClient();
  const { data } = await supabase.from('reports').select(REPORT_SELECT).in('status', FILTERS[f].statuses).order('created_at', { ascending: false }).limit(50);
  return (
    <>
      <PageHeader title="Daftar laporan" subtitle="Laporan warga diperiksa dan diselesaikan oleh Admin." />
      {sp.pesan === 'dihapus' ? <Notice className="mb-4" icon="check" title="Laporan dihapus">Laporan beserta bukti dan catatannya sudah dihapus permanen.</Notice> : null}
      <div className="mb-4 flex w-fit max-w-full gap-1 overflow-x-auto rounded-2xl bg-white p-1 shadow-sm">
        {Object.entries(FILTERS).map(([k, v]) => (
          <Link key={k} href={`/rt/laporan?f=${k}`} aria-current={k === f ? 'page' : undefined}
            className={`min-h-11 shrink-0 whitespace-nowrap rounded-xl px-3 py-2.5 text-center font-semibold ${k === f ? 'bg-biru text-white' : 'hover:bg-biru-muda'}`}>
            {v.label}
          </Link>
        ))}
      </div>
      {data?.length ? <div className="space-y-3">{data.map((r) => <ReportCard key={r.id} r={r} />)}</div> : <EmptyState icon="report" title="Tidak ada laporan pada daftar ini" />}
    </>
  );
}
