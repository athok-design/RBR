import Link from 'next/link';
import TabBar, { TUKAR_JASA_TABS } from '@/components/TabBar';
import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { formatM2, formatRupiah, formatDateTime } from '@/lib/format';
import { OBLIGATION_STATUS, statusOf } from '@/lib/labels';
import { Notice, PageHeader, StatusBadge, EmptyState } from '@/components/ui';
import Icon from '@/components/Icon';

export const metadata = { title: 'Kewajiban tukar jasa' };

const FILTERS = {
  berjalan: 'Berjalan',
  belum_bayar: 'Selisih belum dibayar',
  semua: 'Semua',
};

export default async function KewajibanAdminPage({ searchParams }) {
  await requireProfile(['admin_rt']);
  const sp = await searchParams;
  const f = FILTERS[sp.f] ? sp.f : 'berjalan';
  const supabase = await createClient();
  const { data } = await supabase
    .from('obligations')
    .select('id, status, closed_via, work_summary, scheduled_at, source_land_m2, return_land_m2, created_at, obligor:profiles!obligations_obligor_id_fkey(full_name), recipient:profiles!obligations_recipient_id_fkey(full_name), activity:activities(request:requests(title)), obligation_adjustments(amount, is_current, received_at)')
    .order('created_at', { ascending: false })
    .limit(100);

  const rows = (data || []).map((o) => ({ ...o, adj: (o.obligation_adjustments || []).find((a) => a.is_current) }));
  const list = rows.filter((o) =>
    f === 'semua' ? true
    : f === 'berjalan' ? o.status !== 'fulfilled'
    : o.adj && o.adj.amount > 0 && !o.adj.received_at
  );

  return (
    <>
      <PageHeader title="Tukar Jasa" subtitle="Kegiatan bantuan warga dan kewajiban balasannya." />
      <TabBar tabs={TUKAR_JASA_TABS} active="/rt/kewajiban" />
      {sp.pesan === 'dihapus' ? <Notice className="mb-4" icon="check" title="Kewajiban dihapus">Kewajiban beserta tarif selisih dan ganti ruginya sudah dihapus permanen.</Notice> : null}
      <div className="mb-4 flex w-fit max-w-full gap-1 overflow-x-auto rounded-2xl bg-white p-1 shadow-sm">
        {Object.entries(FILTERS).map(([k, v]) => (
          <Link key={k} href={`/rt/kewajiban?f=${k}`} aria-current={k === f ? 'page' : undefined}
            className={`min-h-11 shrink-0 whitespace-nowrap rounded-xl px-4 py-2.5 text-center font-semibold ${k === f ? 'bg-biru text-white' : 'hover:bg-biru-muda'}`}>{v}</Link>
        ))}
      </div>
      {list.length ? (
        <ul className="space-y-3">
          {list.map((o) => (
            <li key={o.id}>
              <Link href={`/kewajiban/${o.id}`} className="block rounded-2xl border border-garis bg-white p-4 shadow-sm hover:border-biru/50">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-tanah">Asal: {o.activity?.request?.title}</p>
                    <p className="font-bold">{o.obligor?.full_name} <Icon name="swap" size={16} className="inline text-biru" /> {o.recipient?.full_name}</p>
                    <p className="text-sm text-[#4A5568]">Sawah pemohon {formatM2(o.source_land_m2)} · sawah pembantu {formatM2(o.return_land_m2)}{o.scheduled_at ? ` · ${formatDateTime(o.scheduled_at)}` : ''}</p>
                  </div>
                  <div className="text-right">
                    <StatusBadge status={statusOf(OBLIGATION_STATUS, o.status)} />
                    <p className="mt-1 text-sm font-semibold">{o.adj ? `Tarif selisih ${formatRupiah(o.adj.amount)}${o.adj.amount > 0 ? (o.adj.received_at ? ' · sudah dibayar' : ' · belum dibayar') : ''}` : o.closed_via === 'kompensasi' ? 'Ditutup dengan ganti rugi' : 'Belum ditetapkan'}</p>
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon="handshake" title="Tidak ada kewajiban pada daftar ini">
          {f === 'perlu' ? 'Kewajiban muncul di sini setelah jadwal & ukuran lahan balasan disepakati.' : null}
        </EmptyState>
      )}
    </>
  );
}
