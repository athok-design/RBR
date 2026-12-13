import Link from 'next/link';
import WaButton from '@/components/WaButton';
import { notFound } from 'next/navigation';
import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { AUDIT_SELECT } from '@/lib/queries';
import { formatDateTime, formatRupiah, isoToWibInput, todayWib, formatM2 } from '@/lib/format';
import { OBLIGATION_STATUS, COMP_STATUS, RATE_UNIT_LABEL, statusOf } from '@/lib/labels';
import { PageHeader, Card, StatusBadge, InfoRow, Notice, Timeline, SectionTitle, ButtonLink } from '@/components/ui';
import ActionForm from '@/components/ActionForm';
import Icon from '@/components/Icon';
import {
  confirmObligationDone,
  payCompensation, confirmCompensationReceived, setAdjustment, adjustmentReceived, adminCloseObligation, adminDeleteObligation,
} from '@/app/actions/rbr';

export const metadata = { title: 'Kewajiban balasan' };

export default async function DetailKewajibanPage({ params }) {
  const { id } = await params;
  const me = await requireProfile();
  const supabase = await createClient();

  const { data: o } = await supabase
    .from('obligations')
    .select(
      `*, obligor:profiles!obligations_obligor_id_fkey(full_name), recipient:profiles!obligations_recipient_id_fkey(full_name),
       source_field:farm_fields!obligations_source_field_id_fkey(label), return_field:farm_fields!obligations_return_field_id_fkey(label),
       activity:activities(id, scheduled_at, request:requests(id, title, rt:rt_units(name:label), wt:work_types(name, compensation))),
       return_request:requests!obligations_return_request_id_fkey(id, title, status, wt:work_types(name, compensation), activities(id, scheduled_at, status, participants(user_id, consent))),
       obligation_adjustments(id, source_land_m2, return_land_m2, diff_m2, rate_amount, rate_unit, amount, payer_id, payee_id, basis, note, is_current, correction_reason, set_at, received_at, setter:profiles!obligation_adjustments_set_by_fkey(full_name)),
       compensation_agreements(id, amount, currency, note, proposed_by, obligor_agreed_at, recipient_agreed_at, received_confirmed_at, status, created_at)`
    )
    .eq('id', id)
    .maybeSingle();
  if (!o) notFound();

  const isObligor = o.obligor_id === me.id;
  const isRecipient = o.recipient_id === me.id;
  const isParty = isObligor || isRecipient;
  const other = isObligor ? o.recipient : o.obligor;
  const otherId = isObligor ? o.recipient_id : o.obligor_id;
  const comps = (o.compensation_agreements || []).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const activeComp = comps.find((c) => ['awaiting_party_consent', 'awaiting_recipient_confirmation', 'received'].includes(c.status));

  let contact = null;
  if (isParty) {
    const { data } = await supabase.rpc('rbr_get_contact', { p_user: otherId });
    contact = data?.phone || null;
  }
  const adjustments = (o.obligation_adjustments || []).sort((a, b) => b.set_at.localeCompare(a.set_at));
  const currentAdj = adjustments.find((a) => a.is_current);
  const { data: preview } = await supabase.rpc('rbr_adjustment_preview', { p_ob: id });
  const isAdmin = me.role === 'admin_rt';
  const nameOf = (uid) => (uid === o.obligor_id ? o.obligor?.full_name : uid === o.recipient_id ? o.recipient?.full_name : '—');
  const { data: events } = await supabase.from('audit_events').select(AUDIT_SELECT).eq('object_type', 'obligation').eq('object_id', id).order('created_at');
  const rq = o.return_request;
  const rqAct = rq?.activities?.[0];
  // Ganti rugi dari Admin: jenis pekerjaan permintaan penerima (bila sudah tertaut), selain itu jenis pekerjaan asal
  const gantiRugiWt = rq?.wt || o.activity?.request?.wt;
  const sudahSetujuJadwal = rqAct?.participants?.some((p) => p.user_id === o.obligor_id && p.consent === 'agreed') || (rqAct && rqAct.status !== 'awaiting_participant_consent');
  const sudahWaktunya = o.scheduled_at && isoToWibInput(o.scheduled_at).slice(0, 10) <= todayWib();

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        back={me.role === 'warga' ? '/kewajiban' : '/rt/kewajiban'}
        title="Kewajiban balasan"
        badge={<StatusBadge status={statusOf(OBLIGATION_STATUS, o.status)} />}
      />

      <Card>
        <dl className="divide-y divide-garis">
          <InfoRow label="Asal bantuan">
            <Link href={`/kegiatan/${o.activity?.id}`} className="font-semibold text-biru underline">{o.activity?.request?.title}</Link>
            <span className="block text-sm text-[#59625A]">{formatDateTime(o.activity?.scheduled_at)} · {o.activity?.request?.rt?.name}</span>
          </InfoRow>
          <InfoRow label="Pihak">
            <strong>{o.obligor?.full_name}</strong> (membalas) <Icon name="swap" size={18} className="mx-1 inline text-biru" /> <strong>{o.recipient?.full_name}</strong> (menerima)
          </InfoRow>
          <InfoRow label="Pekerjaan balasan"><strong>{o.work_summary}</strong>{o.terms ? <span className="block">{o.terms}</span> : null}</InfoRow>
          <InfoRow label="Jadwal balasan">
            {o.scheduled_at ? formatDateTime(o.scheduled_at) : rqAct ? formatDateTime(rqAct.scheduled_at) : `Mengikuti permintaan bantuan ${o.recipient?.full_name}`}
            {rq ? <Link href={`/permintaan/${rq.id}`} className="block text-sm font-semibold text-biru underline">Permintaan: {rq.title}</Link> : null}
          </InfoRow>
          {isParty && contact ? <InfoRow label={`Hubungi ${other?.full_name}`}><WaButton phone={contact} name={other?.full_name} small text={`Halo ${other?.full_name}, saya ${me.full_name} (Rakyat Bantu Rakyat), tentang bantuan balasan ${o.work_summary || ''}.`} /></InfoRow> : null}
          {o.status === 'fulfilled' ? <InfoRow label="Ditutup">{formatDateTime(o.fulfilled_at)} · {o.closed_via === 'kompensasi' ? 'dengan ganti rugi' : o.closed_via === 'admin' ? 'ditandai lunas oleh Admin' : 'pekerjaan balasan dilaksanakan'}</InfoRow> : null}
        </dl>
      </Card>

      {/* ---------- Bantuan balasan lewat permintaan si penerima ---------- */}
      {o.status === 'awaiting_schedule' ? (
        <Card className="mt-4 border-2 border-[#E8C860]">
          <h2 className="text-lg font-bold">Bantuan balasan</h2>
          {rq ? (
            <p className="mt-1">
              {isObligor ? 'Anda' : o.obligor?.full_name} otomatis masuk sebagai <strong>peserta balasan</strong> di permintaan{' '}
              <Link href={`/permintaan/${rq.id}`} className="font-semibold text-biru underline">{rq.title}</Link> milik {isRecipient ? 'Anda' : o.recipient?.full_name}
              {' '}dan mengisi 1 dari kuota tenaga.
              {rqAct ? <> Jadwal: <strong>{formatDateTime(rqAct.scheduled_at)}</strong>.{isObligor ? <> Tekan <Link href={`/kegiatan/${rqAct.id}`} className="font-semibold text-biru underline">Setuju</Link> di halaman kegiatan bila bisa hadir.</> : null}</> : ' Jadwal belum diajukan.'}
            </p>
          ) : isRecipient ? (
            <>
              <p className="mt-1">Saat Anda butuh bantuan, buat permintaan bantuan. <strong>{o.obligor?.full_name}</strong> otomatis ikut sebagai peserta balasan (mengisi 1 dari kuota tenaga).</p>
              <div className="mt-3"><ButtonLink href="/permintaan/baru" icon="plus">Buat permintaan bantuan</ButtonLink></div>
            </>
          ) : (
            <p className="mt-1">Menunggu {o.recipient?.full_name} membuat permintaan bantuan. {isObligor ? 'Anda' : o.obligor?.full_name} otomatis dimasukkan sebagai peserta balasan dan diminta menyetujui jadwalnya.</p>
          )}
        </Card>
      ) : null}

      {isRecipient && ['scheduled', 'awaiting_confirmation'].includes(o.status) ? (
        <Card className="mt-4 border-2 border-[#E8C860]">
          <h2 className="text-lg font-bold">Konfirmasi bantuan balasan</h2>
          {sudahWaktunya ? (
            <ActionForm action={confirmObligationDone.bind(null, id)} submitLabel="Ya, sudah dikerjakan" submitIcon="check" submitName="intent" submitValue="ya"
              extraButtons={<button type="submit" name="intent" value="tidak" className="min-h-11 rounded-xl border-2 border-[#8A938A] bg-white px-4 font-semibold hover:bg-[#EEF0EC]">Belum sesuai</button>}>
              <p className="mt-1">Apakah {o.obligor?.full_name} sudah mengerjakan seluruh sawah <strong>{o.return_field?.label || 'Anda'}</strong> ({formatM2(o.return_land_m2)})?</p>
              <label htmlFor="note_c" className="label mt-3">Catatan (wajib bila belum sesuai)</label>
              <input id="note_c" name="note" maxLength={300} className="input" />
            </ActionForm>
          ) : (
            <p className="mt-1">Tombol konfirmasi muncul mulai tanggal kegiatan, {formatDateTime(o.scheduled_at)}.</p>
          )}
        </Card>
      ) : null}

      {isObligor && o.status === 'scheduled' ? (
        <Notice className="mt-4" icon="calendar">
          Datang ke sawah <strong>{o.return_field?.label || o.recipient?.full_name}</strong> milik {o.recipient?.full_name} ({formatM2(o.return_land_m2)}) pada {formatDateTime(o.scheduled_at)} dan kerjakan seluruh sawahnya. Setelah itu {o.recipient?.full_name} yang menekan Konfirmasi.
        </Notice>
      ) : null}

      {o.status === 'awaiting_payment' ? (
        <Notice tone="yellow" icon="info" className="mt-4">
          Bantuan balasan sudah dikonfirmasi. Kewajiban selesai setelah uang tarif selisih dikonfirmasi diterima (lihat di bawah).
        </Notice>
      ) : null}

      {/* ---------- Tarif selisih berdasarkan selisih luas ---------- */}
      <SectionTitle>Tarif selisih luas sawah</SectionTitle>
      <Card>
        <dl className="divide-y divide-garis">
          <InfoRow label={`Sawah ${o.obligor?.full_name}`}>
            {o.source_field?.label ? `${o.source_field.label} · ` : ''}{formatM2(o.source_land_m2)}
          </InfoRow>
          <InfoRow label={`Sawah ${o.recipient?.full_name}`}>
            {o.return_land_m2 != null ? `${o.return_field?.label ? `${o.return_field.label} · ` : ''}${formatM2(o.return_land_m2)}` : 'Belum dipilih'}
          </InfoRow>
        </dl>

        {currentAdj ? (
          <div className="mt-3 rounded-2xl border-2 border-biru/20 bg-biru-muda p-4">
            <p className="text-sm font-semibold uppercase tracking-wide text-biru">Tarif yang harus dibayar</p>
            <p className="mt-1 text-2xl font-extrabold text-biru">{formatRupiah(currentAdj.amount)}</p>
            <p className="font-semibold">
              {currentAdj.amount > 0 ? `${nameOf(currentAdj.payer_id)} membayar kepada ${nameOf(currentAdj.payee_id)} (langsung antarwarga)` : 'Luas sama — tidak ada penyesuaian'}
            </p>
            <p className="mt-2 text-[15px]">Dasar perhitungan: {currentAdj.basis}</p>
            <p className="text-[15px]">Tarif yang dipakai: {formatRupiah(currentAdj.rate_amount)} {RATE_UNIT_LABEL[currentAdj.rate_unit]} (dikunci saat penetapan)</p>
            {currentAdj.note && currentAdj.note !== 'Dihitung otomatis dari luas sawah terdaftar' ? <p className="text-[15px]">Catatan: {currentAdj.note}</p> : null}
            {currentAdj.amount > 0 ? (
              <div className="mt-3 rounded-xl bg-white p-3">
                {currentAdj.received_at ? (
                  <p className="flex items-center gap-2 font-semibold text-ok-tua"><Icon name="check" size={18} /> Sudah diterima {nameOf(currentAdj.payee_id)} · {formatDateTime(currentAdj.received_at)}</p>
                ) : currentAdj.payee_id === me.id ? (
                  <ActionForm action={adjustmentReceived.bind(null, id)} submitLabel="Uang selisih sudah saya terima" submitIcon="check" className="[&>div]:mt-0"
                    confirm={`Anda menyatakan sudah menerima ${formatRupiah(currentAdj.amount)} dari ${nameOf(currentAdj.payer_id)}.`} confirmLabel="Ya, sudah diterima">
                    <p className="mb-2 text-[15px]">Status: <strong>belum dibayar</strong>. Tekan tombol ini setelah {nameOf(currentAdj.payer_id)} membayar.</p>
                  </ActionForm>
                ) : (
                  <p className="text-[15px]">Status: <strong>belum dibayar</strong>.{currentAdj.payer_id === me.id ? ` Bayar langsung ke ${nameOf(currentAdj.payee_id)}, lalu minta ia menekan “sudah diterima”.` : ''}</p>
                )}
              </div>
            ) : null}
            {currentAdj.correction_reason ? <p className="text-[15px]">Alasan koreksi: {currentAdj.correction_reason}</p> : null}
            <p className="mt-1 text-sm text-[#4A5568]">{currentAdj.correction_reason ? `Dikoreksi ${currentAdj.setter?.full_name}` : 'Dihitung otomatis'} · {formatDateTime(currentAdj.set_at)}</p>
          </div>
        ) : preview?.siap ? (
          <div className="mt-3 rounded-2xl border border-dashed border-biru/40 p-4">
            <p className="text-sm font-semibold uppercase tracking-wide text-[#4A5568]">Perkiraan (belum tercatat)</p>
            <p className="mt-1 text-xl font-bold text-biru">{formatRupiah(preview.amount)}</p>
            <p className="text-[15px]">{preview.amount > 0 ? `${preview.payer_name} membayar kepada ${preview.payee_name}` : 'Luas sama — tidak ada penyesuaian'}</p>
            <p className="mt-1 text-sm">{preview.basis}</p>
          </div>
        ) : (
          <p className="mt-3 text-[#4A5568]">{preview?.alasan || 'Perhitungan belum tersedia.'}</p>
        )}

        {isAdmin && o.closed_via !== 'kompensasi' && o.status !== 'cancelled' && preview?.siap ? (
          <ActionForm
            action={setAdjustment.bind(null, id)}
            submitLabel={currentAdj ? 'Hitung ulang & koreksi' : 'Tetapkan tarif'}
            submitIcon="check"
            confirm={`Tarif selisih ${formatRupiah(preview.amount)} akan dicatat ke akun ${o.obligor?.full_name} dan ${o.recipient?.full_name} dengan tarif yang berlaku saat ini. Tidak perlu konfirmasi ulang warga.`}
            confirmLabel="Ya, tetapkan"
          >
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="adj_note" className="label">Catatan (opsional)</label>
                <input id="adj_note" name="note" maxLength={300} className="input" />
              </div>
              {currentAdj ? (
                <div>
                  <label htmlFor="adj_reason" className="label">Alasan koreksi (wajib)</label>
                  <input id="adj_reason" name="reason" required maxLength={300} className="input" />
                </div>
              ) : null}
            </div>
          </ActionForm>
        ) : null}

        {adjustments.filter((a) => !a.is_current).length ? (
          <details className="mt-3">
            <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold text-[#4A5568]">Riwayat penetapan sebelumnya</summary>
            <ul className="space-y-1 text-sm">
              {adjustments.filter((a) => !a.is_current).map((a) => (
                <li key={a.id} className="rounded-lg bg-latar px-2 py-1">{formatRupiah(a.amount)} · tarif {formatRupiah(a.rate_amount)}/{a.rate_unit} · {a.setter?.full_name} · {formatDateTime(a.set_at)}</li>
              ))}
            </ul>
          </details>
        ) : null}
        {isParty ? <p className="mt-3 text-sm text-[#4A5568]">Tidak setuju dengan perhitungan? Ajukan laporan kategori “Masalah lain”.</p> : null}
      </Card>

      {/* ---------- Ganti rugi (nominal ditetapkan Admin) ---------- */}
      <SectionTitle>Ganti rugi (bila tidak bisa membalas)</SectionTitle>
      <Card>
        <p className="text-[15px]">
          Nominal ditetapkan Admin untuk pekerjaan <strong>{gantiRugiWt?.name || '—'}</strong>: <strong>{formatRupiah(gantiRugiWt?.compensation || 0)}</strong>.
          Tarif selisih luas sawah (di atas) tetap berlaku terpisah.
        </p>

        {activeComp ? (
          <dl className="mt-3 divide-y divide-garis">
            <InfoRow label="Ganti rugi"><strong className="text-lg">{formatRupiah(activeComp.amount)}</strong> · {o.obligor?.full_name} membayar kepada {o.recipient?.full_name}</InfoRow>
            {activeComp.note ? <InfoRow label="Alasan">{activeComp.note}</InfoRow> : null}
            <InfoRow label="Status"><StatusBadge status={statusOf(COMP_STATUS, activeComp.status)} />{activeComp.received_confirmed_at ? <span className="ml-2 text-sm">{formatDateTime(activeComp.received_confirmed_at)}</span> : null}</InfoRow>
          </dl>
        ) : null}

        {activeComp?.status === 'awaiting_recipient_confirmation' && isRecipient ? (
          <ActionForm action={confirmCompensationReceived.bind(null, activeComp.id, id)} submitLabel="Ganti rugi sudah saya terima" submitIcon="check"
            confirm={`Anda menyatakan sudah menerima ${formatRupiah(activeComp.amount)} dari ${o.obligor?.full_name}.`}
            confirmLabel="Ya, sudah menerima" />
        ) : null}
        {activeComp?.status === 'awaiting_recipient_confirmation' && isObligor ? (
          <p className="mt-3">Bayar {formatRupiah(activeComp.amount)} langsung ke {o.recipient?.full_name}, lalu minta ia menekan “sudah diterima”.</p>
        ) : null}

        {!activeComp && isObligor && o.status === 'awaiting_schedule' && !sudahSetujuJadwal ? (
          <details className="mt-3">
            <summary className="min-h-11 cursor-pointer content-center font-semibold text-merah">Saya tidak bisa membalas — bayar ganti rugi</summary>
            <ActionForm action={payCompensation.bind(null, id)} submitLabel={`Bayar ganti rugi ${formatRupiah(gantiRugiWt?.compensation || 0)}`} variant="danger"
              confirm={`Anda tidak jadi membalas dengan tenaga dan membayar ganti rugi ${formatRupiah(gantiRugiWt?.compensation || 0)} kepada ${o.recipient?.full_name}${rq ? ', serta keluar dari permintaannya' : ''}. Tarif selisih sawah tetap berlaku.`}
              confirmLabel="Ya, bayar ganti rugi">
              <label htmlFor="note_k" className="label mt-3">Alasan (opsional)</label>
              <input id="note_k" name="note" maxLength={300} className="input" placeholder="Contoh: sakit" />
            </ActionForm>
          </details>
        ) : null}
      </Card>

      {isParty && o.status !== 'fulfilled' ? (
        <div className="mt-6">
          <ButtonLink href={`/laporan/baru?target=obligation:${id}`} variant="ghost" icon="report">Laporkan kendala (sakit / belum dipenuhi)</ButtonLink>
        </div>
      ) : null}

      {me.role === 'admin_rt' ? (
        <Card className="mt-6 border-2 border-merah/30">
          <h2 className="text-lg font-bold text-merah">Tindakan Admin</h2>
          {o.status !== 'fulfilled' ? (
            <ActionForm action={adminCloseObligation.bind(null, id)} submitLabel="Tandai lunas" submitIcon="check" variant="secondary">
              <label htmlFor="adm_note" className="label mt-3">Alasan menandai lunas (wajib)</label>
              <input id="adm_note" name="note" required maxLength={300} className="input" />
            </ActionForm>
          ) : null}
          <ActionForm action={adminDeleteObligation.bind(null, id)} submitLabel="Hapus kewajiban ini" variant="danger" className="[&>div]:mt-3"
            confirm="Kewajiban ini beserta tarif selisih dan ganti rugi akan dihapus permanen. Laporan terkait TIDAK dihapus — hanya kaitannya dilepas."
            confirmLabel="Ya, hapus permanen">
            <label htmlFor="del_ob_reason" className="label mt-3">Alasan menghapus (wajib)</label>
            <input id="del_ob_reason" name="reason" required maxLength={300} className="input" />
          </ActionForm>
        </Card>
      ) : null}

      <SectionTitle>Garis waktu</SectionTitle>
      <Card><Timeline events={events} /></Card>
    </div>
  );
}
