import Link from 'next/link';
import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { REQ_SELECT } from '@/lib/queries';
import { PageHeader, EmptyState, ButtonLink } from '@/components/ui';
import { RequestCard } from '@/components/cards';
import ActionForm from '@/components/ActionForm';
import { confirmDone } from '@/app/actions/rbr';
import { todayWib, formatDateTime } from '@/lib/format';

// Tanggal (WIB) dari timestamp, format YYYY-MM-DD
const tglWib = (iso) => new Date(new Date(iso).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);

export const metadata = { title: 'Permintaan bantuan' };

const TABS = [
  { key: 'saya', label: 'Permintaan saya' },
];
const PER_PAGE = 10;

export default async function PermintaanPage({ searchParams }) {
  const me = await requireProfile(['warga']);
  const sp = await searchParams;
  const tab = TABS.some((t) => t.key === sp.tab) ? sp.tab : 'saya';
  const page = Math.max(1, Number(sp.hal) || 1);
  const from = (page - 1) * PER_PAGE;
  const supabase = await createClient();

  let items = [];
  let count = 0;
  if (tab === 'saya') {
    const { data, count: c } = await supabase
      .from('requests')
      .select(REQ_SELECT, { count: 'exact' })
      .eq('requester_id', me.id)
      .order('created_at', { ascending: false })
      .range(from, from + PER_PAGE - 1);
    const ids = (data || []).map((r) => r.id);
    const { data: acts } = ids.length
      ? await supabase.from('activities').select('id, request_id, status, scheduled_at, requester_done_at').in('request_id', ids)
      : { data: [] };
    items = (data || []).map((r) => ({ r, act: (acts || []).find((a) => a.request_id === r.id) }));
    count = c || 0;
  }
  const pages = Math.max(1, Math.ceil(count / PER_PAGE));

  return (
    <>
      <PageHeader
        title="Permintaan saya"
        subtitle="Permintaan bantuan untuk sawah Anda sendiri."
        action={<ButtonLink href="/permintaan/baru" icon="plus">Buat permintaan</ButtonLink>}
      />
      {TABS.length > 1 ? (
      <div className="mb-4 flex w-fit max-w-full gap-1 overflow-x-auto rounded-2xl bg-white p-1 shadow-sm" role="tablist">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/permintaan?tab=${t.key}`}
            role="tab"
            aria-selected={tab === t.key}
            className={`min-h-11 shrink-0 whitespace-nowrap rounded-xl px-3 py-2.5 text-center font-semibold ${tab === t.key ? 'bg-biru text-white' : 'text-[#3D453D] hover:bg-biru-muda'}`}
          >
            {t.label}
          </Link>
        ))}
      </div>
      ) : null}

      {items.length ? (
        <div className="space-y-3">
          {items.map(({ r, act }) => (
            <RequestCard
              key={r.id}
              r={r}
              extra={
                act && act.status === 'scheduled' && !act.requester_done_at ? (
                  tglWib(act.scheduled_at) <= todayWib() ? (
                    <ActionForm
                      action={confirmDone.bind(null, act.id)}
                      submitLabel="Konfirmasi: pekerjaan sudah dilakukan"
                      submitIcon="check"
                      className="[&>div]:mt-0"
                      buttonClassName="min-h-10 px-3 text-[15px]"
                      confirm="Anda menyatakan pekerjaan sudah dilakukan. Kegiatan menjadi selesai dan kewajiban balasan kepada setiap peserta dicatat."
                      confirmLabel="Ya, sudah terlaksana"
                    />
                  ) : (
                    <span className="text-sm text-[#59625A]">Konfirmasi selesai mulai {formatDateTime(act.scheduled_at)}</span>
                  )
                ) : null
              }
            />
          ))}
        </div>
      ) : (
        <EmptyState
          title="Belum ada permintaan"
          action={<ButtonLink href="/permintaan/baru" icon="plus">Buat permintaan</ButtonLink>}
        >
          Buat permintaan saat sawah Anda butuh bantuan. Untuk ikut membantu warga lain, buka menu Bantu Warga.
        </EmptyState>
      )}

      {pages > 1 ? (
        <nav className="mt-5 flex items-center justify-center gap-3" aria-label="Halaman">
          {page > 1 ? <Link className="min-h-11 rounded-xl border-2 border-biru px-4 py-2 font-semibold text-biru" href={`/permintaan?tab=${tab}&hal=${page - 1}`}>Sebelumnya</Link> : null}
          <span>Halaman {page} dari {pages}</span>
          {page < pages ? <Link className="min-h-11 rounded-xl border-2 border-biru px-4 py-2 font-semibold text-biru" href={`/permintaan?tab=${tab}&hal=${page + 1}`}>Berikutnya</Link> : null}
        </nav>
      ) : null}
    </>
  );
}
