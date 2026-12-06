import Link from 'next/link';
import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { formatRupiah, formatDateTime } from '@/lib/format';
import { PageHeader, Card, StatusBadge, EmptyState, Notice, SectionTitle } from '@/components/ui';
import ActionForm from '@/components/ActionForm';
import { adjustmentReceived, confirmCompensationReceived } from '@/app/actions/rbr';

export const metadata = { title: 'Pembayaran' };

// Semua uang antarwarga (tarif selisih & ganti rugi). Uang dibayar langsung (offline, misalnya di sawah);
// aplikasi hanya mencatat — penerima menekan "Uang sudah saya terima".
export default async function PembayaranPage() {
  const me = await requireProfile(['warga']);
  const supabase = await createClient();
  const { data } = await supabase
    .from('obligations')
    .select(`id, obligor_id, recipient_id, created_at,
      obligor:profiles!obligations_obligor_id_fkey(full_name), recipient:profiles!obligations_recipient_id_fkey(full_name),
      activity:activities(request:requests(title)),
      obligation_adjustments(amount, payer_id, payee_id, received_at, is_current, diff_m2),
      compensation_agreements(id, amount, status, received_confirmed_at)`)
    .or(`obligor_id.eq.${me.id},recipient_id.eq.${me.id}`)
    .order('created_at', { ascending: false });

  const nama = (o, uid) => (uid === o.obligor_id ? o.obligor?.full_name : o.recipient?.full_name);
  const items = [];
  (data || []).forEach((o) => {
    const asal = o.activity?.request?.title || 'Tukar jasa';
    const adj = (o.obligation_adjustments || []).find((a) => a.is_current);
    if (adj && Number(adj.amount) > 0) {
      items.push({
        key: `s-${o.id}`, obId: o.id, jenis: 'Tarif selisih sawah', ket: `Selisih ${Number(adj.diff_m2).toLocaleString('id-ID')} m² · ${asal}`,
        amount: adj.amount, payerId: adj.payer_id, payeeId: adj.payee_id, payer: nama(o, adj.payer_id), payee: nama(o, adj.payee_id),
        doneAt: adj.received_at, action: adjustmentReceived.bind(null, o.id),
      });
    }
    (o.compensation_agreements || []).filter((c) => ['awaiting_recipient_confirmation', 'received'].includes(c.status)).forEach((c) => {
      items.push({
        key: `g-${c.id}`, obId: o.id, jenis: 'Ganti rugi (tidak membalas)', ket: asal,
        amount: c.amount, payerId: o.obligor_id, payeeId: o.recipient_id, payer: o.obligor?.full_name, payee: o.recipient?.full_name,
        doneAt: c.received_confirmed_at, action: confirmCompensationReceived.bind(null, c.id, o.id),
      });
    });
  });

  const bayar = items.filter((i) => i.payerId === me.id && !i.doneAt);
  const terima = items.filter((i) => i.payeeId === me.id && !i.doneAt);
  const lunas = items.filter((i) => i.doneAt);
  const total = (list) => list.reduce((n, i) => n + Number(i.amount), 0);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Pembayaran" subtitle="Tarif selisih sawah dan ganti rugi antarwarga." />
      <Notice className="mb-5">Uang dibayar <strong>langsung</strong> antarwarga (misalnya saat bertemu di sawah). Setelah menerima uang, <strong>penerima</strong> menekan “Uang sudah saya terima”.</Notice>

      <SectionTitle>Harus saya bayar {bayar.length ? `· ${formatRupiah(total(bayar))}` : ''}</SectionTitle>
      {bayar.length ? (
        <div className="space-y-3">
          {bayar.map((i) => (
            <Card key={i.key}>
              <Baris i={i} />
              <p className="mt-2 text-[15px]">Bayar langsung ke <strong>{i.payee}</strong>, lalu minta ia menekan “Uang sudah saya terima”.</p>
            </Card>
          ))}
        </div>
      ) : <EmptyState icon="check" title="Tidak ada yang perlu dibayar" />}

      <SectionTitle>Akan saya terima {terima.length ? `· ${formatRupiah(total(terima))}` : ''}</SectionTitle>
      {terima.length ? (
        <div className="space-y-3">
          {terima.map((i) => (
            <Card key={i.key}>
              <Baris i={i} />
              <ActionForm action={i.action} submitLabel="Uang sudah saya terima" submitIcon="check"
                confirm={`Anda menyatakan sudah menerima ${formatRupiah(i.amount)} dari ${i.payer}.`} confirmLabel="Ya, sudah diterima" />
            </Card>
          ))}
        </div>
      ) : <EmptyState icon="check" title="Tidak ada uang yang ditunggu" />}

      {lunas.length ? (
        <>
          <SectionTitle>Sudah lunas</SectionTitle>
          <ul className="divide-y divide-garis rounded-2xl border border-garis bg-white px-4 shadow-sm">
            {lunas.map((i) => (
              <li key={i.key} className="flex flex-wrap items-center justify-between gap-2 py-3 text-[15px]">
                <span><strong>{formatRupiah(i.amount)}</strong> · {i.jenis} · {i.payer} → {i.payee}
                  <span className="block text-sm text-[#59625A]">Diterima {formatDateTime(i.doneAt)}</span></span>
                <StatusBadge status={{ label: 'Lunas', tone: 'green' }} />
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

function Baris({ i }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <p className="text-2xl font-extrabold text-biru">{formatRupiah(i.amount)}</p>
        <p className="font-semibold">{i.jenis}</p>
        <p className="text-[15px]">{i.payer} → {i.payee}</p>
        <p className="text-sm text-[#59625A]">{i.ket} · <Link href={`/kewajiban/${i.obId}`} className="font-semibold text-biru underline">lihat kewajiban</Link></p>
      </div>
      <StatusBadge status={{ label: 'Belum dibayar', tone: 'yellow' }} />
    </div>
  );
}
