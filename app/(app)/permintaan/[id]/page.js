import { notFound } from 'next/navigation';
import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { AUDIT_SELECT } from '@/lib/queries';
import { formatDate, formatArea, formatDateTime, formatM2, todayWib, formatRupiah } from '@/lib/format';

// Tanggal (WIB) dari timestamp, format YYYY-MM-DD
const isoToWibDate = (iso) => new Date(new Date(iso).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
import { workLabel, REQUEST_STATUS, ACTIVITY_STATUS, APPLICATION_STATUS, statusOf } from '@/lib/labels';
import { PageHeader, Card, StatusBadge, InfoRow, Notice, Timeline, SectionTitle, ButtonLink } from '@/components/ui';
import { WorkTile } from '@/components/cards';
import Icon from '@/components/Icon';
import WaButton, { formatWa } from '@/components/WaButton';
import ActionForm from '@/components/ActionForm';
import AlurProgress, { langkahPermintaan } from '@/components/AlurProgress';
import HelperFieldSelect from '@/components/HelperFieldSelect';
import TarifEstimate from '@/components/TarifEstimate';
import {
  applyRequest, withdrawApplication, adminDeleteRequest, confirmDone, balasanLeave, setHelperField, cancelRequest, deleteDraft, decideApplication,
} from '@/app/actions/rbr';

export const metadata = { title: 'Detail permintaan' };

export default async function DetailPermintaanPage({ params, searchParams }) {
  const { id } = await params;
  const { pesan } = await searchParams;
  const me = await requireProfile();
  const supabase = await createClient();

  const { data: r } = await supabase
    .from('requests')
    .select(
      `*, requester:profiles!requests_requester_id_fkey(full_name), rt:rt_units(name:label), wt:work_types(compensation, rate_amount, rate_unit),
       applications(id, applicant_id, status, note, helper_field_id, obligation_id, created_at, decided_at, decision_note, applicant:profiles!applications_applicant_id_fkey(full_name, rt:rt_units(name:label))),
       activities(id, status, scheduled_at, schedule_note, requester_confirmed_at, requester_done_at, participants(user_id, consent))`
    )
    .eq('id', id)
    .maybeSingle();
  if (!r) notFound(); // termasuk bila RLS menolak akses

  // Data sawah pemohon & pendaftar (RLS membatasi sesuai hubungan)
  const people = [r.requester_id, ...(r.applications || []).map((a) => a.applicant_id)];
  const isRequester = r.requester_id === me.id;
  const { data: farm } = await supabase.from('farm_fields').select('id, owner_id, label, area_value, area_unit, area_m2, status').in('owner_id', [...people, me.id]).eq('is_active', true);
  const farmOf = (uid) => (farm || []).filter((f) => f.owner_id === uid);
  const fieldById = (fid) => (farm || []).find((f) => f.id === fid) || null;
  // Tarif selisih: sawah pemohon (dipilih di permintaan) vs sawah tiap pembantu
  const rate = r.wt?.rate_amount != null ? { amount: r.wt.rate_amount, unit: r.wt.rate_unit } : null;
  const sawahPemohon = fieldById(r.field_id);
  const pemohonName = r.requester?.full_name || 'Pemohon';
  const tarifOf = (uid, fid) => (
    <TarifEstimate compact sawahPemohon={sawahPemohon} sawahPembantu={fieldById(fid)} rate={rate} pemohon={isRequester ? 'Anda' : pemohonName} pembantu={uid === me.id ? 'Anda' : 'pembantu'} />
  );
  // Nomor WA sesama warga aktif satu desa (untuk negosiasi lewat WhatsApp)
  const { data: wa } = me.role === 'warga' || me.role === 'admin_rt' ? await supabase.rpc('rbr_contacts', { p_users: people }) : { data: {} };
  const waOf = (uid) => (wa || {})[uid] || null;
  const { data: events } = await supabase.from('audit_events').select(AUDIT_SELECT).eq('object_type', 'request').eq('object_id', id).order('created_at');

  const act = r.activities?.[0] || null;
  const myApp = r.applications?.find((a) => a.applicant_id === me.id);
  const iAmParticipant = act?.participants?.some((p) => p.user_id === me.id);
  const closed = ['completed', 'cancelled'].includes(r.status);
  // Kuota: pendaftar diterima + peserta balasan
  const terisi = (r.applications || []).filter((a) => a.status === 'accepted').length;
  const penuh = terisi >= (r.capacity || 0);
  const relatedParty = isRequester || myApp || iAmParticipant;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        back={me.role === 'warga' ? '/permintaan' : '/rt/kegiatan'}
        title={r.title}
        subtitle={`${r.requester?.full_name} · ${r.rt?.name}`}
        badge={<StatusBadge status={statusOf(REQUEST_STATUS, r.status)} />}
      />

      <AlurProgress step={langkahPermintaan(r.status)} />
      {pesan === 'terbit' ? <Notice className="mb-4" icon="check" title="Permintaan diterbitkan">Warga satu desa dapat mendaftar. Anda yang memilih peserta dari pendaftar.</Notice> : null}
      {pesan === 'draf' ? <Notice className="mb-4" icon="check" title="Draf tersimpan">Lengkapi dan terbitkan kapan saja.</Notice> : null}
      {pesan === 'diubah' ? <Notice className="mb-4" icon="check" title="Perubahan tersimpan">{r.status === 'open' ? 'Permintaan terbuka untuk pendaftar.' : 'Rincian permintaan diperbarui.'}</Notice> : null}
      {r.status === 'expired' ? (
        <Notice tone="red" icon="alert" className="mb-4" title="Permintaan kedaluwarsa">
          Jadwalnya sudah lewat sebelum peserta lengkap atau semua setuju.{isRequester ? ' Ganti tanggal lewat “Ubah rincian” di bawah agar terbuka lagi, atau batalkan permintaan.' : ''}
        </Notice>
      ) : null}
      {r.status === 'cancelled' ? <Notice tone="red" icon="alert" className="mb-4" title="Permintaan dibatalkan">Alasan: {r.cancel_reason}</Notice> : null}

      <Card>
        <div className="flex gap-4">
          <WorkTile type={r.work_type} size="lg" />
          <dl className="min-w-0 flex-1 divide-y divide-garis">
            <InfoRow label="Pekerjaan">{workLabel(r.work_type)}</InfoRow>
            {r.requester_id !== me.id ? (
              <InfoRow label="Pemohon">
                <span className="flex flex-wrap items-center gap-2">
                  <span>{r.requester?.full_name}{waOf(r.requester_id) ? <span className="text-[#59625A]"> · WA {formatWa(waOf(r.requester_id))}</span> : null}</span>
                  <WaButton phone={waOf(r.requester_id)} name={r.requester?.full_name} small
                    text={`Halo ${r.requester?.full_name}, saya ${me.full_name} (Rakyat Bantu Rakyat). Saya ingin membicarakan permintaan bantuan ${workLabel(r.work_type)} Anda di ${r.location || 'sawah Anda'}.`} />
                </span>
              </InfoRow>
            ) : null}
            <InfoRow label="Lokasi">{r.location || '—'}</InfoRow>
            <InfoRow label="Lahan yang dikerjakan">
              <strong>{sawahPemohon ? `Seluruh ${sawahPemohon.label} · ${formatM2(sawahPemohon.area_m2)}` : formatM2(r.land_m2)}</strong>
              {r.land_checked_area ? (
                <span className="mt-1 block rounded-lg bg-biru-muda px-2 py-1 text-[15px]">
                  Hasil pemeriksaan Admin: <strong>{formatArea(r.land_checked_area, r.land_unit)}</strong>
                  {r.land_checked_note ? ` — ${r.land_checked_note}` : ''}
                </span>
              ) : (
                <span className="block text-sm text-[#59625A]">Bantuan selalu untuk seluruh bidang sawah.</span>
              )}
            </InfoRow>
            <InfoRow label="Tenaga & jadwal">{r.capacity ?? "—"} orang · {formatDate(r.date_start)}, jam {(r.work_time || '07:00').slice(0, 5)} WIB</InfoRow>
            <InfoRow label="Kesediaan imbal balik">
              {r.return_agreement ? (
                <span className="inline-flex items-center gap-1.5 font-semibold text-ok-tua"><Icon name="check" size={18} /> Pemohon bersedia membalas bantuan (tukar jasa)</span>
              ) : <span className="text-[#59625A]">Belum dicentang</span>}
            </InfoRow>
            {r.notes ? <InfoRow label="Catatan">{r.notes}</InfoRow> : null}
            {!isRequester && farmOf(r.requester_id).length ? (
              <InfoRow label="Data sawah pemohon"><FarmSummary fields={farmOf(r.requester_id)} /></InfoRow>
            ) : null}
          </dl>
        </div>

        {isRequester && r.status === 'draft' ? (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-garis pt-4">
            <ButtonLink href={`/permintaan/${id}/ubah`} icon="clipboard">Lanjutkan draf</ButtonLink>
            <ActionForm
              action={deleteDraft.bind(null, id)}
              submitLabel="Hapus draf"
              variant="danger-outline"
              confirm="Draf ini akan dihapus permanen dan tidak dapat dikembalikan."
              confirmLabel="Ya, hapus draf"
              className="[&>div]:mt-0"
            />
          </div>
        ) : null}
        {isRequester && ['open', 'expired'].includes(r.status) && !act ? (
          <div className="mt-4 border-t border-garis pt-4">
            <ButtonLink href={`/permintaan/${id}/ubah`} variant="secondary" icon="clipboard">Ubah rincian</ButtonLink>
          </div>
        ) : null}
      </Card>

      {act ? (
        <Card className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-bold">Kegiatan · {formatDateTime(act.scheduled_at)}</p>
              <div className="mt-1"><StatusBadge status={statusOf(ACTIVITY_STATUS, act.status)} /></div>
            </div>
            <ButtonLink href={`/kegiatan/${act.id}`} variant="secondary">Buka kegiatan</ButtonLink>
          </div>
          {isRequester && ['scheduled', 'in_progress', 'awaiting_completion_confirmation'].includes(act.status) && !act.requester_done_at ? (
            <div className="mt-4 border-t border-garis pt-4">
              <p className="font-semibold">Pekerjaan sudah selesai dikerjakan?</p>
              {isoToWibDate(act.scheduled_at) <= todayWib() ? (
                <ActionForm
                  action={confirmDone.bind(null, act.id)}
                  submitLabel="Konfirmasi: pekerjaan sudah dilakukan"
                  submitIcon="check"
                  confirm={`Anda menyatakan pekerjaan sudah dilakukan oleh ${(act.participants || []).length} peserta. Kegiatan menjadi selesai dan kewajiban balasan Anda kepada setiap peserta dicatat.`}
                  confirmLabel="Ya, sudah terlaksana"
                />
              ) : (
                <p className="mt-1 text-[15px] text-[#59625A]">Tombol konfirmasi muncul mulai tanggal kegiatan, {formatDateTime(act.scheduled_at)}.</p>
              )}
            </div>
          ) : null}
        </Card>
      ) : null}

      {/* ---------- Pendaftaran terbuka ---------- */}
      {!isRequester && me.role === 'warga' && !iAmParticipant ? (
        <Card className="mt-4">
          <h2 className="text-xl font-bold">Pendaftaran warga</h2>
          {myApp?.obligation_id ? (
            <>
              <p className="mt-1"><StatusBadge status={{ label: 'Peserta balasan', tone: 'green' }} /></p>
              <p className="mt-2 text-[15px]">
                Anda otomatis masuk karena masih berutang <strong>bantuan balasan</strong> kepada {pemohonName}. Anda mengisi 1 dari {r.capacity} tenaga yang dibutuhkan.
                Kegiatan otomatis terjadwal begitu peserta lengkap.
              </p>
              {!closed ? (
                <details className="mt-3">
                  <summary className="min-h-11 cursor-pointer content-center font-semibold text-merah">Tidak bisa hadir?</summary>
                  <ActionForm
                    action={balasanLeave.bind(null, id)}
                    submitLabel={r.rescheduled ? 'Saya tidak bisa hadir' : `Tidak bisa — bayar ganti rugi ${formatRupiah(r.wt?.compensation || 0)}`}
                    variant="danger"
                    confirm={r.rescheduled
                      ? `Anda keluar dari permintaan ini tanpa ganti rugi (tanggalnya pernah diganti). Utang balasan Anda pindah ke permintaan ${pemohonName} berikutnya.`
                      : `Anda keluar dan wajib membayar ganti rugi ${formatRupiah(r.wt?.compensation || 0)} kepada ${pemohonName}. Tarif selisih sawah tetap berlaku.`}
                    confirmLabel="Ya, saya tidak bisa hadir"
                  >
                    <label htmlFor="note_bl" className="label mt-3">Alasan (opsional)</label>
                    <input id="note_bl" name="note" maxLength={300} className="input" placeholder="Contoh: sakit" />
                  </ActionForm>
                </details>
              ) : null}
            </>
          ) : myApp && ['pending', 'accepted'].includes(myApp.status) ? (
            <>
              <p className="mt-1">Status pendaftaran: <StatusBadge status={statusOf(APPLICATION_STATUS, myApp.status)} /></p>
              <p className="mt-1 text-[15px]">
                {myApp.status === 'pending' ? 'Menunggu pemohon menerima atau menolak pendaftaran Anda.' : 'Anda diterima sebagai peserta. Kegiatan otomatis terjadwal begitu peserta lengkap.'}
              </p>
              {myApp.helper_field_id ? (
                <>
                  <p className="mt-2 text-[15px]">Sawah Anda yang dibantu balik: <strong>{fieldById(myApp.helper_field_id)?.label}</strong> · {formatM2(fieldById(myApp.helper_field_id)?.area_m2)}</p>
                  <TarifEstimate sawahPemohon={sawahPemohon} sawahPembantu={fieldById(myApp.helper_field_id)} rate={rate} pemohon={pemohonName} pembantu="Anda" />
                </>
              ) : null}
              {myApp.status === 'pending' && !closed ? (
                myApp.helper_field_id ? (
                  <details className="mt-3">
                    <summary className="min-h-11 cursor-pointer content-center font-semibold text-biru">Ganti sawah</summary>
                    <ActionForm action={setHelperField.bind(null, id)} submitLabel="Simpan" submitIcon="check">
                      <HelperFieldSelect fields={farmOf(me.id)} sawahPemohon={sawahPemohon} rate={rate} pemohon={pemohonName} defaultField={myApp.helper_field_id} />
                    </ActionForm>
                  </details>
                ) : (
                  <ActionForm action={setHelperField.bind(null, id)} submitLabel="Simpan" submitIcon="check">
                    <p className="mt-2 rounded-lg bg-oranye-muda px-3 py-2 text-[15px]">Pilih sawah Anda agar pemohon bisa menerima Anda.</p>
                    <HelperFieldSelect fields={farmOf(me.id)} sawahPemohon={sawahPemohon} rate={rate} pemohon={pemohonName} defaultField="" />
                  </ActionForm>
                )
              ) : null}
              {['open', 'selection'].includes(r.status) ? (
                <ActionForm action={withdrawApplication.bind(null, id)} submitLabel="Batalkan pendaftaran" variant="danger-outline" confirm="Pendaftaran Anda akan dibatalkan dan nama Anda dihapus dari daftar calon peserta." confirmLabel="Ya, batalkan" />
              ) : null}
            </>
          ) : ['open', 'selection'].includes(r.status) ? (
            <ActionForm action={applyRequest.bind(null, id)} submitLabel={myApp?.status === 'rejected' ? 'Daftar ulang sebagai pembantu' : 'Daftar sebagai Pembantu'} submitIcon="plus">
              {myApp?.status === 'rejected' ? (
                <p className="mt-2 rounded-lg bg-[#FBEAEA] px-2 py-1">Pendaftaran sebelumnya ditolak pemohon{myApp.decision_note ? `: “${myApp.decision_note}”` : '.'}</p>
              ) : null}
              <HelperFieldSelect fields={farmOf(me.id)} sawahPemohon={sawahPemohon} rate={rate} pemohon={pemohonName} defaultField={myApp?.helper_field_id || ''} />
            </ActionForm>
          ) : (
            <p className="mt-1">Pendaftaran sudah ditutup.</p>
          )}
        </Card>
      ) : null}

      {/* ---------- Pemohon: respons & pemilihan peserta ---------- */}
      {isRequester && r.status !== 'draft' ? (
        <>
          <SectionTitle>Pendaftar</SectionTitle>
          <Card>
            <p className={`mb-3 rounded-lg px-3 py-2 text-[15px] ${penuh ? 'bg-[#E3F1E5]' : 'bg-oranye-muda'}`}>
              Peserta: <strong>{terisi} dari {r.capacity} orang</strong>
              {(r.applications || []).some((a) => a.obligation_id) ? ` (termasuk ${(r.applications || []).filter((a) => a.obligation_id).length} peserta balasan)` : ''}.{' '}
              {penuh ? 'Lengkap — kegiatan otomatis terjadwal.' : 'Tekan Terima pada pendaftar; begitu lengkap, kegiatan otomatis terjadwal.'}
            </p>
            {(r.applications || []).filter((a) => a.status !== 'withdrawn').length ? (
              <ul className="divide-y divide-garis">
                {r.applications.filter((a) => a.status !== 'withdrawn').map((a) => (
                  <li key={a.id} className="py-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p><strong>{a.applicant?.full_name}</strong> <span className="text-[#59625A]">· {a.applicant?.rt?.name}</span></p>
                        {a.obligation_id ? <p className="text-sm font-semibold text-oranye">Peserta balasan — berutang bantuan balasan kepada Anda (masuk otomatis, wajib ikut)</p> : null}
                        {a.note ? <p className="text-sm">“{a.note}”</p> : null}
                        {a.helper_field_id && !a.obligation_id ? (
                          <>
                            <p className="text-sm">Sawah yang dibantu balik: {fieldById(a.helper_field_id)?.label} · {formatM2(fieldById(a.helper_field_id)?.area_m2)}</p>
                            {tarifOf(a.applicant_id, a.helper_field_id)}
                          </>
                        ) : null}
                        <div className="mt-1 text-sm"><FarmSummary fields={farmOf(a.applicant_id)} /></div>
                        <div className="mt-2"><WaButton phone={waOf(a.applicant_id)} name={a.applicant?.full_name} small
                          text={`Halo ${a.applicant?.full_name}, saya ${me.full_name} (Rakyat Bantu Rakyat). Terima kasih sudah mendaftar membantu ${workLabel(r.work_type)} di ${r.location || 'sawah saya'}.`} /></div>
                      </div>
                      <StatusBadge status={a.obligation_id ? { label: 'Peserta balasan', tone: 'green' } : statusOf(APPLICATION_STATUS, a.status)} />
                    </div>
                    {['open', 'selection', 'scheduled'].includes(r.status) && !a.obligation_id ? (
                      a.status === 'pending' && penuh ? (
                        <p className="mt-2 text-sm text-[#59625A]">Kuota sudah penuh.</p>
                      ) : a.status === 'pending' ? (
                        <ActionForm
                          action={decideApplication.bind(null, a.id, id)}
                          submitLabel="Terima"
                          submitIcon="check"
                          submitName="intent"
                          submitValue="terima"
                          className="[&>div]:mt-2"
                          extraButtons={
                            <button type="submit" name="intent" value="tolak" className="min-h-11 rounded-xl border-2 border-merah bg-white px-4 font-semibold text-merah hover:bg-[#FBEAEA]">Tolak</button>
                          }
                        />
                      ) : (
                        <details className="mt-2">
                          <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold text-biru">Ubah keputusan</summary>
                          <ActionForm
                            action={decideApplication.bind(null, a.id, id)}
                            submitLabel={a.status === 'accepted' ? 'Tolak pendaftar ini' : 'Terima pendaftar ini'}
                            submitIcon={a.status === 'accepted' ? undefined : 'check'}
                            variant={a.status === 'accepted' ? 'danger-outline' : 'primary'}
                            submitName="intent"
                            submitValue={a.status === 'accepted' ? 'tolak' : 'terima'}
                            className="[&>div]:mt-1"
                          />
                        </details>
                      )
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[#59625A]">Belum ada pendaftar.</p>
            )}
          </Card>


          {!closed ? (
            <details className="mt-6 rounded-2xl border border-garis bg-white p-4">
              <summary className="min-h-11 cursor-pointer content-center font-semibold text-merah">Batalkan permintaan</summary>
              <ActionForm action={cancelRequest.bind(null, id)} submitLabel="Batalkan permintaan" variant="danger" confirm="Permintaan dan kegiatan yang belum terlaksana akan dibatalkan. Peserta tidak lagi diminta hadir. Tindakan ini tidak dapat dikembalikan." confirmLabel="Ya, batalkan">
                <label htmlFor="reason" className="label mt-3">Alasan pembatalan</label>
                <input id="reason" name="reason" required maxLength={300} className="input" />
              </ActionForm>
            </details>
          ) : null}
        </>
      ) : null}

      {relatedParty && me.role === 'warga' && r.status !== 'draft' ? (
        <div className="mt-6">
          <ButtonLink href={`/laporan/baru?target=request:${id}`} variant="ghost" icon="report">Minta pemeriksaan Admin (laporkan ketidaksesuaian)</ButtonLink>
        </div>
      ) : null}

      {me.role === 'admin_rt' ? (
        <Card className="mt-6 border-2 border-merah/30">
          <h2 className="text-lg font-bold text-merah">Tindakan Admin</h2>
          <ActionForm action={adminDeleteRequest.bind(null, id)} submitLabel="Hapus permintaan ini" variant="danger"
            confirm="Permintaan ini beserta kegiatan, pendaftar, peserta, utang balasan yang lahir darinya, dan laporan terkait akan dihapus permanen dan tidak dapat dikembalikan."
            confirmLabel="Ya, hapus permanen" />
        </Card>
      ) : null}

      <SectionTitle>Garis waktu</SectionTitle>
      <Card><Timeline events={events} /></Card>
    </div>
  );
}

function FarmSummary({ fields }) {
  if (!fields?.length) return <span className="text-[#59625A]">Data sawah belum diisi.</span>;
  const total = fields.reduce((n, f) => n + Number(f.area_m2), 0);
  return (
    <span>
      Sawah: {fields.map((f) => `${f.label} ${Number(f.area_value).toLocaleString('id-ID')} ${f.area_unit}`).join(', ')} · total {formatM2(total)}
    </span>
  );
}
