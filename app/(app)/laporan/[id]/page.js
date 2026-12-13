import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireProfile } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { AUDIT_SELECT } from '@/lib/queries';
import { formatDateTime, formatArea } from '@/lib/format';
import { REPORT_CATEGORY, REPORT_STATUS, REPORT_DONE, MEDIATION_TYPE, OBLIGATION_STATUS, statusOf } from '@/lib/labels';
import { PageHeader, Card, StatusBadge, InfoRow, Notice, Timeline, SectionTitle } from '@/components/ui';
import ActionForm from '@/components/ActionForm';
import Icon from '@/components/Icon';
import { commentReport, addEvidence, reportAction, adminDeleteReport, resolveDispute } from '@/app/actions/rbr';

export const metadata = { title: 'Detail laporan' };

export default async function DetailLaporanPage({ params, searchParams }) {
  const { id } = await params;
  const { pesan } = await searchParams;
  const me = await requireProfile();
  const supabase = await createClient();

  const { data: rp } = await supabase
    .from('reports')
    .select(
      `*, reporter:profiles!reports_reporter_id_fkey(full_name), rt:rt_units(name:label),
       request:requests(id, title, land_area, land_unit, land_checked_area, requester:profiles!requests_requester_id_fkey(full_name)),
       activity:activities(id, scheduled_at, request:requests(title, land_area, land_unit, requester:profiles!requests_requester_id_fkey(full_name))),
       obligation:obligations(id, status, work_summary, scheduled_at, obligor:profiles!obligations_obligor_id_fkey(full_name), recipient:profiles!obligations_recipient_id_fkey(full_name), activity:activities(request:requests(title))),
       field:farm_fields(id, label, area_value, area_unit, area_m2, status, owner:profiles!farm_fields_owner_id_fkey(full_name)),
       report_attachments(id, storage_path, mime_type, size_bytes, created_at),
       report_comments(id, body, created_at, author:profiles!report_comments_author_id_fkey(full_name)),
       mediation_entries(id, level, entry_type, note, outcome, shared_with_parties, created_at, officer:profiles!mediation_entries_officer_id_fkey(full_name))`
    )
    .eq('id', id)
    .maybeSingle();
  if (!rp) notFound();

  // Pratinjau bukti hanya setelah akses diperiksa (RLS Storage) — URL bertanda tangan 5 menit
  const atts = rp.report_attachments || [];
  let signed = [];
  if (atts.length) {
    const { data } = await supabase.storage.from('bukti-laporan').createSignedUrls(atts.map((a) => a.storage_path), 300);
    signed = data || [];
  }
  const { data: events } = await supabase.from('audit_events').select(AUDIT_SELECT).eq('object_type', 'report').eq('object_id', id).order('created_at');

  const isOfficer = me.role === 'admin_rt';
  const isReporter = rp.reporter_id === me.id;
  const closed = REPORT_DONE.includes(rp.status);
  const canRtAct = me.role === 'admin_rt' && !closed;
  const entries = (rp.mediation_entries || []).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const comments = (rp.report_comments || []).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const landSrc = rp.request || rp.activity?.request;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        back={me.role === 'admin_rt' ? '/rt/laporan' : '/laporan'}
        title={REPORT_CATEGORY[rp.category]}
        subtitle={`Pelapor: ${rp.reporter?.full_name} · ${rp.rt?.name} · ${formatDateTime(rp.created_at)}`}
        badge={<StatusBadge status={statusOf(REPORT_STATUS, rp.status)} />}
      />
      {pesan === 'terkirim' ? <Notice className="mb-4" icon="check" title="Laporan terkirim">Admin akan memeriksa uraian dan bukti Anda.</Notice> : null}
      {pesan === 'bukti-gagal' ? <Notice tone="yellow" icon="alert" className="mb-4" title="Laporan terkirim, bukti belum terunggah">Coba unggah ulang bukti di bawah.</Notice> : null}
      {!closed ? <Notice tone="gray" icon="info" className="mb-4">Ini adalah <strong>laporan warga</strong>, belum hasil pemeriksaan. Admin akan menindaklanjuti dan menulis hasilnya di sini.</Notice> : null}

      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <Card>
          <h2 className="text-lg font-bold">Uraian pelapor</h2>
          <p className="mt-1 whitespace-pre-line">{rp.description}</p>
          <dl className="mt-3 divide-y divide-garis border-t border-garis">
            {rp.obligation ? (
              <InfoRow label="Terkait kewajiban">
                <Link href={`/kewajiban/${rp.obligation.id}`} className="font-semibold text-biru underline">{rp.obligation.obligor?.full_name} → {rp.obligation.recipient?.full_name}</Link>
                <span className="block text-sm">{rp.obligation.work_summary} · asal: {rp.obligation.activity?.request?.title}</span>
                <span className="mt-1 block"><StatusBadge status={statusOf(OBLIGATION_STATUS, rp.obligation.status)} /></span>
              </InfoRow>
            ) : null}
            {rp.activity ? (
              <InfoRow label="Terkait kegiatan">
                <Link href={`/kegiatan/${rp.activity.id}`} className="font-semibold text-biru underline">{rp.activity.request?.title}</Link>
                <span className="block text-sm">Pemohon {rp.activity.request?.requester?.full_name} · {formatDateTime(rp.activity.scheduled_at)}</span>
              </InfoRow>
            ) : null}
            {rp.request ? (
              <InfoRow label="Terkait permintaan">
                <Link href={`/permintaan/${rp.request.id}`} className="font-semibold text-biru underline">{rp.request.title}</Link>
                <span className="block text-sm">Pemohon {rp.request.requester?.full_name}</span>
              </InfoRow>
            ) : null}
            {rp.category === 'luas_sawah' && landSrc ? (
              <InfoRow label="Data luas">
                Dicatat pemohon: {formatArea(landSrc.land_area, landSrc.land_unit)}
                {rp.request?.land_checked_area ? <span className="block">Hasil pemeriksaan: <strong>{formatArea(rp.request.land_checked_area, landSrc.land_unit)}</strong></span> : null}
              </InfoRow>
            ) : null}
            {rp.field ? (
              <InfoRow label="Terkait data sawah">
                {rp.field.owner?.full_name} · {rp.field.label}: {Number(rp.field.area_value).toLocaleString('id-ID')} {rp.field.area_unit}
                {me.role === 'admin_rt' ? <Link href="/rt/sawah" className="ml-2 font-semibold text-biru underline">Koreksi di menu Sawah</Link> : null}
              </InfoRow>
            ) : null}
          </dl>
        </Card>

        <Card>
          <h2 className="text-lg font-bold">Bukti (privat)</h2>
          {atts.length ? (
            <ul className="mt-2 space-y-2">
              {atts.map((a, i) => {
                const url = signed[i]?.signedUrl;
                return (
                  <li key={a.id} className="rounded-xl border border-garis p-2">
                    {url && a.mime_type.startsWith('image/') ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={`Bukti ${i + 1}`} className="max-h-48 w-full rounded-lg object-cover" /></a>
                    ) : url ? (
                      <a href={url} target="_blank" rel="noreferrer" className="flex items-center gap-2 font-semibold text-biru underline"><Icon name="file" /> Bukti {i + 1} (PDF)</a>
                    ) : (
                      <span>Bukti {i + 1} — tidak dapat dimuat</span>
                    )}
                    <span className="mt-1 block text-xs text-[#59625A]">{Math.round(a.size_bytes / 1024)} KB · {formatDateTime(a.created_at)}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-1 text-[#59625A]">Tidak ada bukti.</p>
          )}
          {(isReporter || isOfficer) && !closed ? (
            <ActionForm action={addEvidence.bind(null, id)} submitLabel="Unggah bukti" submitIcon="upload" variant="secondary" resetOnSuccess>
              <label htmlFor="evidence" className="label mt-3">Tambah bukti</label>
              <input id="evidence" name="evidence" type="file" required accept="image/jpeg,image/png,image/webp,application/pdf" className="input py-2.5" />
              <span className="hint">JPG/PNG/WEBP/PDF, maks 5 MB.</span>
            </ActionForm>
          ) : null}
        </Card>
      </div>

      <SectionTitle>Tindak lanjut Admin</SectionTitle>
      <Card>
        {entries.length ? (
          <ol className="space-y-3">
            {entries.map((e) => (
              <li key={e.id} className="rounded-xl border border-garis p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-biru-muda px-2 py-0.5 text-sm font-bold text-biru-tua">
                    Admin
                  </span>
                  <span className="font-semibold">{MEDIATION_TYPE[e.entry_type]}</span>
                </div>
                <p className="mt-1 whitespace-pre-line">{e.note}</p>
                {e.outcome ? <p className="mt-1 rounded-lg bg-biru-muda px-2 py-1"><strong>Hasil:</strong> {e.outcome}</p> : null}
                <p className="mt-1 text-sm text-[#59625A]">{e.officer?.full_name} · {formatDateTime(e.created_at)}</p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-[#59625A]">Belum ada catatan petugas.</p>
        )}
      </Card>

      {canRtAct && rp.category === 'sengketa_kehadiran' ? (
        <Card className="mt-4 border-2 border-biru/30">
          <h2 className="text-xl font-bold">Putuskan sanggahan kehadiran</h2>
          <p className="mt-1 text-[15px] text-[#3D453D]">Tinjau uraian dan bukti pelapor serta tanggapan pemohon. Keputusan dijalankan sekaligus: bila peserta benar, kehadirannya dipulihkan, ganti rugi dibatalkan, dan kewajiban balasan dicatat; bila pemohon benar, status tidak hadir tetap berlaku.</p>
          <ActionForm
            action={resolveDispute.bind(null, id)}
            submitLabel="Simpan keputusan"
            submitIcon="check"
            confirm="Keputusan akan dijalankan sekaligus (mengubah kehadiran, ganti rugi, dan kewajiban terkait) dan tidak bisa dibatalkan dari aplikasi."
            confirmLabel="Ya, putuskan"
          >
            <fieldset className="mt-3">
              <legend className="label">Keputusan</legend>
              <div className="grid gap-2">
                <label className="choice"><input type="radio" name="keputusan" value="peserta" required /> Peserta benar &mdash; dinyatakan hadir</label>
                <label className="choice"><input type="radio" name="keputusan" value="pemohon" required /> Pemohon benar &mdash; peserta memang tidak hadir</label>
              </div>
            </fieldset>
            <div className="mt-3">
              <label htmlFor="reason" className="label">Alasan keputusan (wajib)</label>
              <textarea id="reason" name="reason" required minLength={2} rows={3} maxLength={2000} className="input" placeholder="Contoh: Bukti foto dan keterangan dua peserta lain menegaskan yang bersangkutan hadir." />
            </div>
          </ActionForm>
        </Card>
      ) : null}

      {canRtAct && rp.category !== 'sengketa_kehadiran' ? (
        <Card className="mt-4 border-2 border-biru/30">
          <h2 className="text-xl font-bold">Tindak lanjut Admin</h2>
          <ActionForm
            action={reportAction.bind(null, id)}
            submitLabel="Simpan"
            submitIcon="check"
            resetOnSuccess
            confirm="Catatan akan disimpan dan terlihat oleh pelapor serta pihak terkait. Bila memilih Selesai, laporan ditutup."
            confirmLabel="Ya, simpan"
          >
            <fieldset className="mt-3">
              <legend className="label">Status laporan</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                <label className="choice"><input type="radio" name="action" value="catatan" defaultChecked required /> Diproses — catat tindak lanjut</label>
                <label className="choice"><input type="radio" name="action" value="teruskan_lurah" required /> Diteruskan ke Lurah</label>
                <label className="choice"><input type="radio" name="action" value="selesai" required /> Selesai — tulis hasilnya</label>
              </div>
            </fieldset>
            <div className="mt-3">
              <label htmlFor="outcome" className="label">Hasil penyelesaian (wajib bila memilih Selesai)</label>
              <select id="outcome" name="outcome" defaultValue="" className="input">
                <option value="">— pilih bila menyelesaikan —</option>
                <option value="Dibayar">Dibayar</option>
                <option value="Dimaafkan">Dimaafkan</option>
                <option value="Dibalas di kegiatan lain">Dibalas di kegiatan lain</option>
                <option value="Lainnya">Lainnya</option>
              </select>
            </div>
            <div className="mt-3">
              <label htmlFor="note" className="label">Catatan</label>
              <textarea id="note" name="note" required minLength={2} rows={3} maxLength={2000} className="input" placeholder="Contoh: Sudah menghubungi kedua pihak lewat WA." />
              <span className="hint">Bila memilih Selesai, tulis hasilnya. Contoh: “Sudah dibayar ganti rugi” atau “Luas sawah sudah dikoreksi”.</span>
            </div>
            {rp.field ? <p className="mt-3 text-[15px]">Luas sawah yang salah dikoreksi lewat menu <Link href="/rt/sawah" className="font-semibold text-biru underline">Sawah</Link> (tombol Ubah luas).</p> : null}
          </ActionForm>
        </Card>
      ) : null}

      <SectionTitle>Tanggapan pihak terkait</SectionTitle>
      <Card>
        {comments.length ? (
          <ul className="space-y-3">
            {comments.map((c) => (
              <li key={c.id} className="rounded-xl bg-latar p-3">
                <p className="whitespace-pre-line">{c.body}</p>
                <p className="mt-1 text-sm text-[#59625A]">{c.author?.full_name} · {formatDateTime(c.created_at)}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[#59625A]">Belum ada tanggapan.</p>
        )}
        {me.role === 'warga' && !closed ? (
          <ActionForm action={commentReport.bind(null, id)} submitLabel="Kirim tanggapan" variant="secondary" resetOnSuccess>
            <label htmlFor="body" className="label mt-3">Tanggapan / klarifikasi Anda</label>
            <textarea id="body" name="body" required minLength={2} maxLength={1000} rows={3} className="input" />
          </ActionForm>
        ) : null}
      </Card>

      {me.role === 'admin_rt' ? (
        <Card className="mt-6 border-2 border-merah/30">
          <h2 className="text-lg font-bold text-merah">Tindakan Admin</h2>
          <ActionForm action={adminDeleteReport.bind(null, id)} submitLabel="Hapus laporan ini" variant="danger"
            confirm="Laporan ini beserta bukti, tanggapan, dan catatan Admin akan dihapus permanen dan tidak dapat dikembalikan."
            confirmLabel="Ya, hapus permanen" />
        </Card>
      ) : null}

      <SectionTitle>Garis waktu</SectionTitle>
      <Card><Timeline events={events} /></Card>
    </div>
  );
}
