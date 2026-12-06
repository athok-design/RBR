import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { REQ_SELECT } from '@/lib/queries';
import { APPLICATION_STATUS, statusOf } from '@/lib/labels';
import { getWorkTypes } from '@/lib/warga';
import { PageHeader, EmptyState, StatusBadge, Notice } from '@/components/ui';
import { RequestCard } from '@/components/cards';
import Link from 'next/link';

export const metadata = { title: 'Bantu Warga' };

export default async function CariBantuanPage({ searchParams }) {
  const me = await requireProfile(['warga']);
  const { jenis } = await searchParams;
  const supabase = await createClient();
  let q = supabase
    .from('requests')
    .select(REQ_SELECT)
    .neq('requester_id', me.id)
    .in('status', ['open', 'selection'])
    .order('date_start')
    .limit(50);
  const workTypes = await getWorkTypes(supabase, { all: true });
  if (jenis && workTypes.some((w) => w.id === jenis)) q = q.eq('work_type_id', jenis);
  const [{ data: reqs }, { data: myApps }] = await Promise.all([
    q,
    supabase.from('applications').select('request_id, status').eq('applicant_id', me.id),
  ]);
  const statusFor = (rid) => myApps?.find((a) => a.request_id === rid)?.status;

  return (
    <>
      <PageHeader title="Bantu Warga" subtitle="Permintaan bantuan warga desa yang membuka pendaftaran. Buka detail, lalu daftar sebagai pembantu." />
      <div className="mb-4 flex gap-1 overflow-x-auto rounded-2xl bg-white p-1 shadow-sm">
        {[['', 'Semua'], ...workTypes.filter((w) => w.is_active).map((w) => [w.id, w.name])].map(([k, v]) => (
          <Link key={k} href={k ? `/cari-bantuan?jenis=${k}` : '/cari-bantuan'} aria-current={(jenis || '') === k ? 'page' : undefined}
            className={`min-h-11 whitespace-nowrap rounded-xl px-4 py-2.5 text-center font-semibold ${(jenis || '') === k ? 'bg-biru text-white' : 'hover:bg-biru-muda'}`}>
            {v}
          </Link>
        ))}
      </div>
      {reqs?.length ? (
        <div className="space-y-3">
          {reqs.map((r) => {
            const st = statusFor(r.id);
            return (
              <RequestCard key={r.id} r={r} showStatus={false}
                extra={st && st !== 'withdrawn' ? <StatusBadge status={{ ...statusOf(APPLICATION_STATUS, st), label: 'Pendaftaran Anda: ' + statusOf(APPLICATION_STATUS, st).label }} /> : null} />
            );
          })}
        </div>
      ) : (
        <EmptyState icon="users" title="Belum ada permintaan yang membuka pendaftaran">Permintaan dengan pendaftaran terbuka dari warga desa akan tampil di sini.</EmptyState>
      )}
      <Notice tone="gray" className="mt-5">Mendaftar belum membuat kewajiban apa pun. Kewajiban tukar jasa baru dicatat setelah kegiatan terlaksana dan dikonfirmasi pemohon serta Admin.</Notice>
    </>
  );
}
