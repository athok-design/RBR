import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { AUDIT_SELECT } from '@/lib/queries';
import { formatRupiah, formatDateTime, formatArea, todayWib, formatM2 } from '@/lib/format';
import { ACTIVITY_STATUS, CONSENT_STATUS, OBLIGATION_STATUS, statusOf } from '@/lib/labels';
import { PageHeader, Card, StatusBadge, InfoRow, Notice, Timeline, SectionTitle, ButtonLink } from '@/components/ui';
import ActionForm from '@/components/ActionForm';
import WaButton from '@/components/WaButton';
import { participantConsent, confirmDone, adminDeleteRequest, disputeAttendance } from '@/app/actions/rbr';

export const metadata = { title: 'Kegiatan' };

function Step({ label, done, waitingText = 'Menunggu', doneText = 'Setuju', at }) {
  return (
    <div className="flex items-center justify-between gap-2 py-2">
      <span className="font-medium">{label}</span>
      <span className="text-right">
        <StatusBadge status={done ? { label: doneText, tone: 'green' } : { label: waitingText, tone: 'yellow' }} />
        {done && at ? <span className="block text-xs text-[#59625A]">{formatDateTime(at)}</span> : null}
      </span>
    </div>
  );
}

export default async function KegiatanPage({ params, searchParams }) {
  const { id } = await params;
  const { pesan } = await searchParams;
  const me = await requireProfile();
  const supabase = await createClient();

  const { data: a } = await supabase
    .from('activities')
    .select(
      `*, request:requests(id, title, work_type, capacity, rescheduled, wt:work_types(compensation), applications(applicant_id, obligation_id), location, land_area, land_unit, land_checked_area, requester_id, rt_id, sawah:farm_fields!requests_field_id_fkey(label, area_m2),
         requester:profiles!requests_requester_id_fkey(full_name), rt:rt_units(name:label)),
       participants(id, user_id, consent, consent_note, responded_at, user:profiles!participants_user_id_fkey(full_name)),
       obligations(id, status, recipient:profiles!obligations_recipient_id_fkey(full_name)),
       attendance_marks(user_id, present, status, marked_at, dispute_report_id)`
    )
    .eq('id', id)
    .maybeSingle();
  if (!a) notFound();

  const r = a.request;
  const isRequester = r.requester_id === me.id;
  const mine = a.participants.find((p) => p.user_id === me.id);
  // Peserta balasan = warga yang berutang balasan kepada pemohon (masuk otomatis)
  const balasanIds = (r.applications || []).filter((x) => x.obligation_id).map((x) => x.applicant_id);
  const isBalasan = !!mine && balasanIds.includes(me.id);
  const gantiRugi = r.wt?.compensation || 0;
  const kurang = (r.capacity || 0) - a.participants.length;
  // Wilayah Admin dicek ulang oleh RLS & fungsi database
  const isRt = me.role === 'admin_rt';
  const dateReached = new Date(new Date(a.scheduled_at).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10) <= todayWib();

  // Kontak hanya untuk pihak yang berkegiatan bersama (dicek ulang oleh fungsi database)
  const contactIds = isRequester || isRt ? a.participants.map((p) => p.user_id) : mine ? [r.requester_id] : [];
  const contacts = {};
  await Promise.all(
    contactIds.map(async (uid) => {
      const { data } = await supabase.rpc('rbr_get_contact', { p_user: uid });
      if (data?.phone) contacts[uid] = data.phone;
    })
  );

  const { data: events } = await supabase.from('audit_events').select(AUDIT_SELECT).eq('object_type', 'activity').eq('object_id', id).order('created_at');
  const allAgreed = a.participants.length > 0 && a.participants.every((p) => p.consent === 'agreed');
  const adaPending = a.participants.some((p) => p.consent === 'pending');
  const myMark = (a.attendance_marks || []).find((m) => m.user_id === me.id);
  const disputeOpen = !!myMark && !myMark.present && myMark.status === 'final' && (Date.now() - new Date(myMark.marked_at).getTime()) < 3 * 86400 * 1000;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        back={isRt ? '/rt/kegiatan' : `/permintaan/${r.id}`}
        title={`Kegiatan: ${r.title}`}
        subtitle={`${formatDateTime(a.scheduled_at)} · ${r.requester?.full_name} · ${r.rt?.name}`}
        badge={<StatusBadge status={statusOf(ACTIVITY_STATUS, a.status)} />}
      />

      {pesan === 'diajukan' ? <Notice className="mb-4" icon="check" title="Kegiatan terjadwal">Peserta sudah lengkap dan diberi tahu.</Notice> : null}
      {isRequester && a.status === 'awaiting_participant_consent' && kurang > 0 ? (
        <Notice tone="yellow" icon="alert" className="mb-4" title={`Kurang ${kurang} orang`}>
          Ada peserta yang tidak bisa hadir. <Link className="font-semibold underline" href={`/permintaan/${r.id}`}>Terima pendaftar lain sebagai pengganti</Link> — kegiatan otomatis terjadwal lagi.
        </Notice>
      ) : null}
      {a.status === 'cancelled' ? <Notice tone="red" icon="alert" className="mb-4" title="Kegiatan dibatalkan">{a.cancel_reason}</Notice> : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card>
          <h2 className="mb-1 text-lg font-bold">Ringkasan kesepakatan</h2>
          <dl className="divide-y divide-garis">
            <InfoRow label="Jadwal">{formatDateTime(a.scheduled_at)}{a.schedule_note ? ` — ${a.schedule_note}` : ''}</InfoRow>
            <InfoRow label="Lokasi">{r.location}</InfoRow>
            <InfoRow label="Lahan yang dikerjakan">
              {r.sawah ? `Seluruh ${r.sawah.label} · ${formatM2(r.sawah.area_m2)}` : formatArea(r.land_area, r.land_unit)}
              {r.land_checked_area ? <span className="block text-sm">Hasil pemeriksaan Admin: {formatArea(r.land_checked_area, r.land_unit)}</span> : null}
            </InfoRow>
            <InfoRow label="Kesepakatan balasan"><strong>{a.agreement_summary || '—'}</strong></InfoRow>
            <InfoRow label="Versi rincian">Versi {a.version}{a.version > 1 ? ' (sudah diubah — persetujuan ulang diperlukan)' : ''}</InfoRow>
          </dl>

          <h3 className="mb-1 mt-4 font-bold">Peserta</h3>
          <ul className="divide-y divide-garis">
            {a.participants.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <strong>{p.user?.full_name}</strong>
                  {contacts[p.user_id] ? <span className="mt-1 block"><WaButton phone={contacts[p.user_id]} name={p.profile?.full_name || p.user?.full_name} small text={`Halo, saya ${me.full_name} (Rakyat Bantu Rakyat), tentang kegiatan ${r.title}.`} /></span> : null}
                  {p.consent_note ? <span className="block text-sm text-[#3D453D]">“{p.consent_note}”</span> : null}
                </span>
                <StatusBadge status={statusOf(CONSENT_STATUS, p.consent)} />
              </li>
            ))}
          </ul>
          {mine && contacts[r.requester_id] ? (
            <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">Hubungi pemohon: <WaButton phone={contacts[r.requester_id]} name={r.requester?.full_name} small text={`Halo ${r.requester?.full_name}, saya ${me.full_name} (Rakyat Bantu Rakyat), tentang kegiatan ${r.title}.`} /></p>
          ) : null}
        </Card>

        <Card>
          <h2 className="text-lg font-bold">Konfirmasi</h2>
          <p className="mt-2 text-sm font-semibold uppercase tracking-wide text-[#59625A]">Sebelum kegiatan</p>
          <div className="divide-y divide-garis">
            <Step label="Pemohon" done={!!a.requester_confirmed_at} at={a.requester_confirmed_at} />
            <Step label="Semua peserta" done={allAgreed} />
          </div>
          <p className="mt-3 text-sm font-semibold uppercase tracking-wide text-[#59625A]">Sesudah kegiatan</p>
          <div className="divide-y divide-garis">
            <Step label={`Konfirmasi ${r.requester?.full_name || 'pemohon'}`} done={!!a.requester_done_at} at={a.requester_done_at} waitingText="Belum konfirmasi" doneText="Pekerjaan sudah dilakukan" />
          </div>
          <p className="mt-3 text-sm text-[#3D453D]">Warga yang dibantu menekan <strong>Konfirmasi</strong> setelah pekerjaan benar-benar dilakukan. Setelah itu kewajiban balasan dicatat — dan berlaku sebaliknya saat bantuan dibalas.</p>
        </Card>
      </div>

      {/* ---------- Tindakan sesuai peran ---------- */}
      {mine && ['scheduled', 'awaiting_participant_consent'].includes(a.status) && !a.requester_done_at ? (
        <Card className="mt-4">
          <h2 className="text-xl font-bold">Anda terjadwal ikut membantu</h2>
          <p className="mt-1">Datang sesuai jadwal di atas. {isBalasan ? 'Anda ikut sebagai peserta balasan.' : ''}</p>
          {mine.consent === 'pending' ? (
            <div className="mt-3 rounded-2xl border-2 border-[#E8C860] bg-kuning p-4">
              <p className="font-bold">Konfirmasi kehadiran Anda</p>
              <p className="mt-1 text-[15px]">
                {r.rescheduled
                  ? 'Tanggal/jam kegiatan ini pernah diganti. Pastikan Anda masih bisa hadir pada jadwal di atas, lalu konfirmasi.'
                  : 'Anda otomatis masuk sebagai peserta balasan. Konfirmasi dulu apakah Anda bisa hadir pada jadwal di atas.'}
              </p>
              <ActionForm
                action={participantConsent.bind(null, id)}
                submitLabel="Bisa, saya hadir"
                submitIcon="check"
                submitName="intent"
                submitValue="setuju"
                className="mt-3 [&>div]:mt-0"
              />
            </div>
          ) : (
            <p className="mt-2 font-semibold text-ok-tua">&#10003; Kehadiran Anda sudah dikonfirmasi.</p>
          )}
          <details className="mt-3">
            <summary className="min-h-11 cursor-pointer content-center font-semibold text-merah">Tidak bisa hadir?</summary>
            <ActionForm
              action={participantConsent.bind(null, id)}
              submitLabel={isBalasan ? (r.rescheduled ? 'Saya tidak bisa hadir' : `Tidak bisa — bayar ganti rugi ${formatRupiah(gantiRugi)}`) : 'Saya tidak bisa hadir'}
              variant="danger"
              submitName="intent"
              submitValue="tolak"
              confirm={isBalasan && !r.rescheduled
                ? `Anda keluar dari kegiatan ini dan wajib membayar ganti rugi ${formatRupiah(gantiRugi)} kepada ${r.requester?.full_name}. Tarif selisih sawah tetap berlaku.`
                : `Anda keluar dari kegiatan ini. ${r.requester?.full_name} akan memilih pengganti.${isBalasan ? ' Utang balasan Anda pindah ke permintaannya yang berikutnya (tanpa ganti rugi, karena tanggalnya pernah diganti).' : ''}`}
              confirmLabel="Ya, saya tidak bisa hadir"
            >
              <label htmlFor="note" className="label mt-3">Alasan (opsional)</label>
              <input id="note" name="note" maxLength={300} className="input" placeholder="Contoh: sakit" />
            </ActionForm>
          </details>
        </Card>
      ) : null}


      {['scheduled', 'in_progress', 'awaiting_completion_confirmation'].includes(a.status) &&
      isRequester && !a.requester_done_at ? (
        <Card className="mt-4">
          <h2 className="text-xl font-bold">Konfirmasi pekerjaan sudah dilakukan</h2>
          <p className="mt-1 text-[15px] text-[#3D453D]">Tekan tombol di bawah bila warga yang membantu sudah menyelesaikan pekerjaannya di sawah Anda.</p>
          {adaPending ? (
            <Notice tone="yellow" icon="alert" className="mt-2">Masih ada peserta balasan yang belum mengonfirmasi kehadiran. Minta mereka menekan &ldquo;Bisa, saya hadir&rdquo; dulu — setelah itu Anda bisa mengonfirmasi pelaksanaan.</Notice>
          ) : dateReached ? (
            <ActionForm action={confirmDone.bind(null, id)} submitLabel="Selesaikan & catat kehadiran" submitIcon="check">
              <p className="mt-2 text-[15px]">Centang peserta yang <strong>hadir</strong> mengerjakan. Yang tidak dicentang ditandai <strong>tidak hadir</strong> (mangkir): tidak menimbulkan utang balasan, dan peserta balasan yang tidak hadir dikenai ganti rugi.</p>
              <ul className="mt-2 divide-y divide-garis rounded-xl border border-garis">
                {a.participants.filter((p) => p.consent === 'agreed').map((p) => (
                  <li key={p.id} className="flex items-center gap-3 p-3">
                    <input type="checkbox" name="present" value={p.user_id} defaultChecked id={`pr-${p.id}`} className="size-5 accent-oranye" />
                    <label htmlFor={`pr-${p.id}`} className="flex-1 font-medium">{p.user?.full_name}{balasanIds.includes(p.user_id) ? <span className="ml-1 text-sm font-normal text-oranye">(peserta balasan)</span> : null}</label>
                  </li>
                ))}
              </ul>
              <label htmlFor="note" className="label mt-3">Catatan (opsional)</label>
              <input id="note" name="note" maxLength={300} className="input" />
            </ActionForm>
          ) : (
            <p className="mt-1 text-[#3D453D]">Konfirmasi dapat diberikan pada atau setelah tanggal kegiatan.</p>
          )}
        </Card>
      ) : null}

      {mine && a.requester_done_at && myMark ? (
        <Card className="mt-4">
          <h2 className="text-xl font-bold">Kehadiran Anda</h2>
          {myMark.present ? (
            <p className="mt-1 font-semibold text-ok-tua">&#10003; Anda tercatat hadir di kegiatan ini.</p>
          ) : myMark.status === 'disputed' ? (
            <Notice tone="yellow" icon="alert" className="mt-2" title="Sanggahan sedang ditinjau">Sanggahan kehadiran Anda sudah dikirim dan menunggu keputusan Admin. Selama ditinjau, ganti rugi/selisih terkait ditahan dulu.</Notice>
          ) : myMark.status === 'overturned' ? (
            <p className="mt-1 font-semibold text-ok-tua">&#10003; Sanggahan diterima Admin &mdash; Anda dinyatakan hadir.</p>
          ) : (
            <>
              <Notice tone="red" icon="alert" className="mt-2" title="Anda ditandai tidak hadir">
                Pemohon menandai Anda tidak hadir pada kegiatan ini.{isBalasan ? ` Karena Anda peserta balasan, Anda dikenai ganti rugi ${formatRupiah(gantiRugi)}.` : ''} Jika Anda merasa benar-benar hadir, Anda bisa menyanggah dalam 3 hari sejak ditandai.
              </Notice>
              {disputeOpen ? (
                <details className="mt-3">
                  <summary className="min-h-11 cursor-pointer content-center font-semibold text-biru">Sanggah: saya sebenarnya hadir</summary>
                  <ActionForm action={disputeAttendance.bind(null, id)} submitLabel="Kirim sanggahan" submitIcon="report">
                    <label htmlFor="reason" className="label mt-3">Alasan sanggahan (wajib)</label>
                    <textarea id="reason" name="reason" required minLength={10} maxLength={500} rows={3} className="input" placeholder="Ceritakan secara faktual bahwa Anda hadir dan mengerjakan." />
                    <label htmlFor="evidence" className="label mt-3">Bukti foto/PDF (opsional)</label>
                    <input id="evidence" name="evidence" type="file" accept="image/*,application/pdf" className="input" />
                  </ActionForm>
                </details>
              ) : (
                <p className="mt-2 text-sm text-[#59625A]">Batas 3 hari untuk menyanggah sudah lewat.</p>
              )}
            </>
          )}
        </Card>
      ) : null}

      {a.obligations?.length ? (
        <>
          <SectionTitle>Kewajiban balasan yang tercatat</SectionTitle>
          <div className="space-y-2">
            {a.obligations.map((o) => (
              <Link key={o.id} href={`/kewajiban/${o.id}`} className="flex items-center justify-between gap-2 rounded-2xl border border-garis bg-white p-3.5 hover:border-biru/50">
                <span>{r.requester?.full_name} → <strong>{o.recipient?.full_name}</strong></span>
                <StatusBadge status={statusOf(OBLIGATION_STATUS, o.status)} />
              </Link>
            ))}
          </div>
        </>
      ) : null}

      {(isRequester || mine) && a.status !== 'cancelled' ? (
        <div className="mt-6">
          <ButtonLink href={`/laporan/baru?target=activity:${id}`} variant="ghost" icon="report">Laporkan kendala</ButtonLink>
        </div>
      ) : null}

      {me.role === 'admin_rt' ? (
        <Card className="mt-6 border-2 border-merah/30">
          <h2 className="text-lg font-bold text-merah">Tindakan Admin</h2>
          <ActionForm action={adminDeleteRequest.bind(null, r.id)} submitLabel="Hapus permintaan & kegiatan ini" variant="danger"
            confirm="Permintaan beserta kegiatan ini, pesertanya, dan utang balasan yang lahir darinya akan dihapus permanen. Laporan terkait TIDAK dihapus — hanya kaitannya dilepas."
            confirmLabel="Ya, hapus permanen">
            <label htmlFor="del_req_reason2" className="label mt-3">Alasan menghapus (wajib)</label>
            <input id="del_req_reason2" name="reason" required maxLength={300} className="input" />
          </ActionForm>
        </Card>
      ) : null}

      <SectionTitle>Garis waktu</SectionTitle>
      <Card><Timeline events={events} /></Card>
    </div>
  );
}
