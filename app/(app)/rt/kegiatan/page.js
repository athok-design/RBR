import Link from 'next/link';
import TabBar, { TUKAR_JASA_TABS } from '@/components/TabBar';
import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { REQ_SELECT } from '@/lib/queries';
import { PageHeader, EmptyState, Notice } from '@/components/ui';
import { RequestCard } from '@/components/cards';

export const metadata = { title: 'Kegiatan warga' };

// Semua daftar berupa permintaan warga (buka untuk melihat kegiatan, peserta, atau menghapus)
const FILTERS = {
  semua: { label: 'Semua', statuses: null },
  mencari: { label: 'Mencari peserta', statuses: ['open', 'selection'] },
  terjadwal: { label: 'Terjadwal', statuses: ['scheduled', 'in_progress'] },
  selesai: { label: 'Selesai', statuses: ['completed'] },
  lainnya: { label: 'Kedaluwarsa / batal', statuses: ['expired', 'cancelled'] },
};

export default async function KegiatanRtPage({ searchParams }) {
  const me = await requireProfile(['admin_rt']);
  const sp = await searchParams;
  const f = FILTERS[sp.f] ? sp.f : 'semua';
  const supabase = await createClient();
  let q = supabase.from('requests').select(REQ_SELECT).neq('status', 'draft');
  if (FILTERS[f].statuses) q = q.in('status', FILTERS[f].statuses);
  const { data } = await q.order('date_start', { ascending: false }).limit(100);
  return (
    <>
      <PageHeader title="Tukar Jasa" subtitle="Kegiatan bantuan warga dan kewajiban balasannya." />
      <TabBar tabs={TUKAR_JASA_TABS} active="/rt/kegiatan" />
      <div className="mb-4 flex w-fit max-w-full gap-1 overflow-x-auto rounded-2xl bg-white p-1 shadow-sm">
        {Object.entries(FILTERS).map(([k, v]) => (
          <Link key={k} href={`/rt/kegiatan?f=${k}`} aria-current={k === f ? 'page' : undefined}
            className={`min-h-11 shrink-0 whitespace-nowrap rounded-xl px-3 py-2.5 text-center font-semibold ${k === f ? 'bg-biru text-white' : 'hover:bg-biru-muda'}`}>
            {v.label}
          </Link>
        ))}
      </div>
      {sp.pesan === 'dihapus' ? <Notice className="mb-4" icon="check" title="Permintaan dihapus">Permintaan beserta kegiatan dan datanya sudah dihapus permanen.</Notice> : null}
      {data?.length ? (
        <div className="space-y-3">{data.map((r) => <RequestCard key={r.id} r={r} />)}</div>
      ) : <EmptyState icon="calendar" title="Tidak ada data pada daftar ini" />}
    </>
  );
}
