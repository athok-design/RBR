import Link from 'next/link';
import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { OB_SELECT, OPEN_OB_STATUSES } from '@/lib/queries';
import { PageHeader, EmptyState, Notice } from '@/components/ui';
import { ObligationCard } from '@/components/cards';

export const metadata = { title: 'Kewajiban balasan' };

export default async function KewajibanPage({ searchParams }) {
  const me = await requireProfile(['warga']);
  const { status } = await searchParams;
  const selesai = status === 'selesai';
  const supabase = await createClient();
  let q = supabase
    .from('obligations')
    .select(OB_SELECT)
    .or(`obligor_id.eq.${me.id},recipient_id.eq.${me.id}`)
    .order('created_at', { ascending: false })
    .limit(50);
  q = selesai ? q.eq('status', 'fulfilled') : q.in('status', OPEN_OB_STATUSES);
  const { data } = await q;

  const membalas = (data || []).filter((o) => o.obligor_id === me.id);
  const menerima = (data || []).filter((o) => o.recipient_id === me.id);

  return (
    <>
      <PageHeader title="Kewajiban balasan" subtitle="Bantuan yang perlu Anda balas, dan bantuan balasan yang akan Anda terima." />
      <div className="mb-4 flex w-fit max-w-full gap-1 overflow-x-auto rounded-2xl bg-white p-1 shadow-sm">
        {[['', 'Berjalan'], ['selesai', 'Terpenuhi']].map(([k, l]) => (
          <Link key={k} href={k ? `/kewajiban?status=${k}` : '/kewajiban'} aria-current={(k === 'selesai') === selesai ? 'page' : undefined}
            className={`min-h-11 shrink-0 whitespace-nowrap rounded-xl px-4 py-2.5 text-center font-semibold ${(k === 'selesai') === selesai ? 'bg-biru text-white' : 'hover:bg-biru-muda'}`}>
            {l}
          </Link>
        ))}
      </div>

      <h2 className="mb-2 mt-2 text-xl font-bold">Saya yang membalas ({membalas.length})</h2>
      {membalas.length ? <div className="space-y-3">{membalas.map((o) => <ObligationCard key={o.id} o={o} meId={me.id} />)}</div> : <EmptyState icon="handshake" title="Belum ada kewajiban">Kewajiban muncul setelah kegiatan yang membantu Anda dikonfirmasi.</EmptyState>}

      <h2 className="mb-2 mt-6 text-xl font-bold">Saya yang menerima balasan ({menerima.length})</h2>
      {menerima.length ? <div className="space-y-3">{menerima.map((o) => <ObligationCard key={o.id} o={o} meId={me.id} />)}</div> : <EmptyState icon="handshake" title="Belum ada balasan yang menunggu" />}

      <Notice tone="yellow" className="mt-6">Tidak bisa membalas bantuan (misalnya sakit)? Pilih bayar ganti rugi di halaman kewajiban. Nominalnya ditetapkan Admin per jenis pekerjaan, dan tarif selisih sawah tetap berlaku.</Notice>
    </>
  );
}
