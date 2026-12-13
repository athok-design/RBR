'use server';

// Server Action untuk semua alur RBR.
// Setiap aksi memanggil fungsi database (RPC) yang memvalidasi peran,
// kepemilikan, dan transisi status — sehingga aturan tidak bisa dilewati dari browser.

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { pesanError } from '@/lib/errors';

const s = (fd, k) => String(fd.get(k) ?? '').trim();
const intent = (fd) => s(fd, 'intent');

async function rpc(fn, args) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(fn, args);
  return { data, error: pesanError(error) };
}

function refresh(...paths) {
  paths.forEach((p) => revalidatePath(p));
  revalidatePath('/', 'layout');
}

// ---------------- Permintaan ----------------
export async function saveRequest(requestId, prev, fd) {
  const publish = intent(fd) === 'publish';
  const payload = {
    work_type_id: s(fd, 'work_type_id'),
    location: s(fd, 'location'),
    date_start: s(fd, 'date_start'),
    work_time: s(fd, 'work_time'),
    return_agree: 'on',
    notes: s(fd, 'notes'),
  };
  if (!payload.work_type_id) return { error: 'Pilih jenis pekerjaan, termasuk untuk draf.' };

  const { data, error } = await rpc('rbr_save_request', {
    p_id: requestId,
    p_data: payload,
    p_publish: publish,
  });
  if (error) return { error };
  refresh('/permintaan', '/beranda');
  redirect(`/permintaan/${data}?pesan=${publish ? 'terbit' : requestId ? 'diubah' : 'draf'}`);
}

export async function deleteDraft(requestId) {
  const { error } = await rpc('rbr_delete_draft', { p_request: requestId });
  if (error) return { error };
  refresh('/permintaan');
  redirect('/permintaan?tab=saya');
}

export async function cancelRequest(requestId, prev, fd) {
  const { error } = await rpc('rbr_cancel_request', { p_request: requestId, p_reason: s(fd, 'reason') });
  if (error) return { error };
  refresh(`/permintaan/${requestId}`);
  return { ok: 'Permintaan dibatalkan dan peserta tidak lagi diminta hadir.' };
}

export async function applyRequest(requestId, prev, fd) {
  const { error } = await rpc('rbr_apply', { p_request: requestId, p_availability: null, p_field: s(fd, 'field_id') || null, p_return_date: null });
  if (error) return { error };
  refresh(`/permintaan/${requestId}`);
  return { ok: 'Pendaftaran terkirim. Pendaftar tidak otomatis menjadi peserta — pemohon yang memilih.' };
}

export async function setHelperField(requestId, prev, fd) {
  const { error } = await rpc('rbr_set_helper_field', { p_request: requestId, p_field: s(fd, 'field_id') || null, p_return_date: null });
  if (error) return { error };
  refresh(`/permintaan/${requestId}`);
  return { ok: 'Sawah Anda disimpan.' };
}

export async function withdrawApplication(requestId) {
  const { error } = await rpc('rbr_withdraw_application', { p_request: requestId });
  if (error) return { error };
  refresh(`/permintaan/${requestId}`);
  return { ok: 'Pendaftaran dibatalkan.' };
}

// ---------------- Peserta, jadwal, kegiatan ----------------
export async function participantConsent(activityId, prev, fd) {
  const agree = intent(fd) === 'setuju';
  const { error } = await rpc('rbr_participant_consent', { p_activity: activityId, p_agree: agree, p_note: s(fd, 'note') });
  if (error) return { error };
  refresh(`/kegiatan/${activityId}`, '/kewajiban');
  return { ok: agree ? 'Kehadiran Anda tercatat.' : 'Anda sudah keluar dari kegiatan ini. Pemohon akan memilih pengganti.' };
}

export async function confirmDone(activityId, prev, fd) {
  const present = fd.getAll('present').map(String);
  const { error } = await rpc('rbr_confirm_done', { p_activity: activityId, p_present: present, p_note: s(fd, 'note') });
  if (error) return { error };
  refresh(`/kegiatan/${activityId}`, '/kewajiban', '/rt/kegiatan');
  return { ok: 'Kehadiran peserta dicatat dan kegiatan diselesaikan.' };
}

// ---------------- Kewajiban & ganti rugi ----------------
// Bantuan balasan dijadwalkan lewat permintaan si penerima (peserta balasan otomatis).
export async function confirmObligationDone(obId, prev, fd) {
  const ok = intent(fd) === 'ya';
  const { error } = await rpc('rbr_obligation_confirm_done', { p_ob: obId, p_ok: ok, p_note: s(fd, 'note') });
  if (error) return { error };
  refresh(`/kewajiban/${obId}`, '/kewajiban');
  return { ok: ok ? 'Kewajiban ditutup sebagai terpenuhi.' : 'Catatan Anda terkirim; kewajiban kembali terjadwal.' };
}

export async function adjustmentReceived(obId) {
  const { error } = await rpc('rbr_adjustment_received', { p_ob: obId });
  if (error) return { error };
  refresh(`/kewajiban/${obId}`, '/kewajiban', '/pembayaran');
  return { ok: 'Uang selisih tercatat sudah diterima.' };
}

export async function payCompensation(obId, prev, fd) {
  const { error } = await rpc('rbr_obligation_pay_compensation', { p_ob: obId, p_note: s(fd, 'note') || null });
  if (error) return { error };
  refresh(`/kewajiban/${obId}`, '/kewajiban');
  return { ok: 'Ganti rugi dicatat. Bayar langsung ke penerima, lalu ia menekan “sudah diterima”.' };
}

export async function confirmCompensationReceived(compId, obId) {
  const { error } = await rpc('rbr_compensation_confirm_received', { p_comp: compId });
  if (error) return { error };
  refresh(`/kewajiban/${obId}`, '/kewajiban');
  return { ok: 'Penerimaan dikonfirmasi. Kewajiban ditutup.' };
}

// ---------------- Laporan ----------------
const MIME_OK = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };

async function uploadEvidence(supabase, reportId, file) {
  if (!file || typeof file === 'string' || !file.size) return null;
  if (!MIME_OK.includes(file.type)) return 'Bukti harus berupa JPG, PNG, WEBP, atau PDF.';
  if (file.size > 5 * 1024 * 1024) return 'Ukuran bukti maksimal 5 MB.';
  // Nama berkas acak — tidak memuat nama warga/data pribadi
  const path = `${reportId}/${crypto.randomUUID()}.${EXT[file.type]}`;
  const { error: upErr } = await supabase.storage.from('bukti-laporan').upload(path, file, { contentType: file.type });
  if (upErr) return 'Bukti gagal diunggah. Laporan tetap tersimpan; coba unggah lagi dari halaman laporan.';
  const { error } = await supabase.rpc('rbr_add_attachment', { p_report: reportId, p_path: path, p_mime: file.type, p_size: file.size });
  return error ? pesanError(error) : null;
}

export async function createReport(prev, fd) {
  const target = s(fd, 'target'); // "obligation:<id>" / "activity:<id>" / "request:<id>" / "field:<id>" / "none"
  const [kind, id] = target.split(':');
  const category = s(fd, 'category');
  if (!category) return { error: 'Pilih jenis masalah.' };
  if (!id && category === 'tidak_membalas') return { error: 'Pilih kewajiban atau kegiatan yang dilaporkan.' };
  const description = s(fd, 'description');
  if (description.length < 10) return { error: 'Uraian faktual minimal 10 karakter.' };

  const supabase = await createClient();
  const { data: reportId, error } = await supabase.rpc('rbr_create_report', {
    p_category: category,
    p_description: description,
    p_request: kind === 'request' ? id : null,
    p_activity: kind === 'activity' ? id : null,
    p_obligation: kind === 'obligation' ? id : null,
    p_field: kind === 'field' ? id : null,
  });
  if (error) return { error: pesanError(error) };
  const upErr = await uploadEvidence(supabase, reportId, fd.get('evidence'));
  refresh('/laporan');
  redirect(`/laporan/${reportId}?pesan=${upErr ? 'bukti-gagal' : 'terkirim'}`);
}

export async function addEvidence(reportId, prev, fd) {
  const supabase = await createClient();
  const file = fd.get('evidence');
  if (!file || typeof file === 'string' || !file.size) return { error: 'Pilih berkas bukti.' };
  const err = await uploadEvidence(supabase, reportId, file);
  if (err) return { error: err };
  refresh(`/laporan/${reportId}`);
  return { ok: 'Bukti ditambahkan.' };
}

export async function commentReport(reportId, prev, fd) {
  const body = s(fd, 'body');
  if (body.length < 2) return { error: 'Tulis tanggapan Anda.' };
  const { error } = await rpc('rbr_report_comment', { p_report: reportId, p_body: body });
  if (error) return { error };
  refresh(`/laporan/${reportId}`);
  return { ok: 'Tanggapan terkirim.' };
}

export async function reportAction(reportId, prev, fd) {
  const action = s(fd, 'action');
  const note = s(fd, 'note');
  const { error } = await rpc('rbr_report_action', {
    p_report: reportId,
    p_action: action,
    p_note: note,
    p_outcome: s(fd, 'outcome') || null,
  });
  if (error) return { error };
  refresh(`/laporan/${reportId}`, '/rt/laporan');
  const msg = action === 'selesai' ? 'Laporan diselesaikan.' : action === 'teruskan_lurah' ? 'Laporan diteruskan ke Lurah.' : 'Tindak lanjut dicatat.';
  return { ok: msg };
}

// ---------------- Sanggahan kehadiran (A5/A6) ----------------
export async function disputeAttendance(activityId, prev, fd) {
  const supabase = await createClient();
  const reason = s(fd, 'reason');
  if (reason.length < 10) return { error: 'Tuliskan alasan sanggahan, minimal 10 karakter.' };
  const { data: reportId, error } = await supabase.rpc('rbr_dispute_attendance', { p_activity: activityId, p_reason: reason });
  if (error) return { error: pesanError(error) };
  const upErr = await uploadEvidence(supabase, reportId, fd.get('evidence'));
  refresh(`/kegiatan/${activityId}`, '/laporan');
  return { ok: upErr ? 'Sanggahan terkirim. Bukti gagal diunggah \u2014 bisa ditambah dari halaman laporan.' : 'Sanggahan terkirim. Admin akan meninjau.' };
}

export async function resolveDispute(reportId, prev, fd) {
  const pesertaBenar = s(fd, 'keputusan') === 'peserta';
  const { error } = await rpc('rbr_resolve_dispute', { p_report: reportId, p_peserta_benar: pesertaBenar, p_reason: s(fd, 'reason') });
  if (error) return { error };
  refresh(`/laporan/${reportId}`, '/rt/laporan');
  return { ok: 'Keputusan sanggahan tercatat.' };
}

// ---------------- Profil & data warga ----------------
export async function updateProfile(prev, fd) {
  const full_name = s(fd, 'full_name');
  const phone = s(fd, 'phone');
  if (full_name.length < 2) return { error: 'Nama minimal 2 huruf.' };
  if (phone && !/^(\+?62|0)8[0-9]{7,11}$/.test(phone)) return { error: 'Nomor WhatsApp tidak valid, contoh 081234567890.' };
  // Validasi akhir (wajib untuk warga) di fungsi database
  const { error } = await rpc('rbr_update_profile', { p_name: full_name, p_phone: phone });
  if (error) return { error };
  refresh('/profil');
  return { ok: 'Profil diperbarui.' };
}

export async function setWargaStatus(userId, status, prev, fd) {
  const reason = fd && typeof fd.get === 'function' ? s(fd, 'reason') : '';
  const { error } = await rpc('rbr_set_warga_status', { p_user: userId, p_status: status, p_reason: reason || null });
  if (error) return { error };
  refresh('/rt/warga', '/rt');
  const msg = status === 'active' ? 'Warga diverifikasi dan dapat memakai aplikasi.'
    : status === 'suspended' ? 'Akun warga ditangguhkan. Ia masih bisa masuk dan menyelesaikan utang, tapi tak bisa membuat permintaan atau mendaftar membantu.'
    : 'Akun warga dinonaktifkan.';
  return { ok: msg };
}

// Admin membuatkan kata sandi baru untuk warga (akun warga tidak memakai email)
export async function resetWargaPassword(userId, prev, fd) {
  const password = String(fd.get('password') || '');
  if (password.length < 8) return { error: 'Kata sandi baru minimal 8 karakter.' };
  const { error } = await rpc('rbr_admin_reset_password', { p_user: userId, p_password: password });
  if (error) return { error };
  return { ok: 'Kata sandi baru tersimpan. Sampaikan langsung kepada warga yang bersangkutan.' };
}

// ---------------- Dusun, RW & RT (Admin) ----------------
export async function saveHamlet(id, prev, fd) {
  const { error } = await rpc('rbr_save_hamlet', { p_id: id, p_name: s(fd, 'name') });
  if (error) return { error };
  refresh('/rt/wilayah', '/daftar');
  return { ok: id ? 'Nama dusun disimpan.' : 'Dusun ditambahkan.' };
}

export async function saveRt(id, prev, fd) {
  const { error } = await rpc('rbr_save_rt', { p_id: id, p_hamlet: s(fd, 'hamlet_id'), p_rw: s(fd, 'rw'), p_name: s(fd, 'name') });
  if (error) return { error };
  refresh('/rt/wilayah', '/daftar');
  return { ok: id ? 'RT disimpan.' : 'RT ditambahkan dan langsung bisa dipilih warga.' };
}

export async function deleteWilayah(kind, id) {
  const { error } = await rpc('rbr_delete_wilayah', { p_kind: kind, p_id: id });
  if (error) return { error };
  refresh('/rt/wilayah', '/daftar');
  return { ok: kind === 'rt' ? 'RT dihapus.' : 'Dusun dihapus.' };
}

// ---------------- Jenis pekerjaan (Admin) ----------------
export async function saveWorkType(id, active, prev, fd) {
  const name = s(fd, 'name');
  if (name.length < 2) return { error: 'Nama pekerjaan minimal 2 huruf.' };
  const raw = s(fd, 'workers');
  const workers = raw ? Number(raw) : null;
  if (raw && !(Number.isInteger(workers) && workers >= 1 && workers <= 50)) return { error: 'Jumlah orang harus angka 1–50.' };
  const rawC = s(fd, 'compensation').replace(/[^0-9]/g, '');
  const compensation = rawC ? Number(rawC) : null;
  const rawR = s(fd, 'rate_amount').replace(/[^0-9]/g, '');
  const rateAmount = rawR ? Number(rawR) : null;
  const rateUnit = s(fd, 'rate_unit') || null;
  const { error } = await rpc('rbr_save_work_type', { p_id: id, p_name: name, p_active: active, p_workers: workers, p_compensation: compensation, p_rate_amount: rateAmount, p_rate_unit: rateUnit });
  if (error) return { error };
  refresh('/rt/pekerjaan', '/permintaan/baru', '/cari-bantuan');
  return { ok: id ? (active ? 'Jenis pekerjaan disimpan.' : 'Jenis pekerjaan dinonaktifkan.') : `“${name}” ditambahkan dan langsung tampil di formulir warga.` };
}

// ---------------- Foto profil ----------------
const FOTO_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export async function uploadAvatar(prev, fd) {
  const file = fd.get('foto');
  if (!file || typeof file === 'string' || !file.size) return { error: 'Pilih foto terlebih dahulu.' };
  const ext = FOTO_TYPES[file.type];
  if (!ext) return { error: 'Foto harus berformat JPG, PNG, atau WEBP.' };
  if (file.size > 2 * 1024 * 1024) return { error: 'Ukuran foto maksimal 2 MB.' };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: 'Sesi berakhir. Silakan masuk lagi.' };
  const { data: me } = await supabase.rpc('rbr_my_profile');
  const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
  const { error: upErr } = await supabase.storage.from('foto-profil').upload(path, file, { contentType: file.type });
  if (upErr) return { error: 'Foto gagal diunggah. Coba lagi.' };
  const { error } = await supabase.rpc('rbr_set_avatar', { p_path: path });
  if (error) return { error: pesanError(error) };
  if (me?.avatar_path) await supabase.storage.from('foto-profil').remove([me.avatar_path]);
  refresh('/profil');
  return { ok: 'Foto profil diperbarui.' };
}

export async function removeAvatar() {
  const supabase = await createClient();
  const { data: me } = await supabase.rpc('rbr_my_profile');
  const { error } = await supabase.rpc('rbr_set_avatar', { p_path: null });
  if (error) return { error: pesanError(error) };
  if (me?.avatar_path) await supabase.storage.from('foto-profil').remove([me.avatar_path]);
  refresh('/profil');
  return { ok: 'Foto profil dihapus.' };
}

// ---------------- Data sawah ----------------
export async function saveField(fieldId, prev, fd) {
  const area = Number(s(fd, 'area').replace(',', '.'));
  if (!(area > 0)) return { error: 'Isi luas sawah dengan angka lebih dari 0.' };
  const { error } = await rpc('rbr_save_field', {
    p_id: fieldId, p_label: s(fd, 'label'), p_rt: s(fd, 'rt_id') || null, p_area: area, p_unit: s(fd, 'unit'), p_location: s(fd, 'location'),
  });
  if (error) return { error };
  refresh('/sawah', '/profil');
  return { ok: fieldId ? 'Data sawah diperbarui dan menunggu verifikasi ulang Admin.' : 'Bidang sawah ditambahkan dan menunggu verifikasi Admin.' };
}

export async function deactivateField(fieldId) {
  const { error } = await rpc('rbr_deactivate_field', { p_id: fieldId });
  if (error) return { error };
  refresh('/sawah');
  return { ok: 'Bidang sawah dinonaktifkan. Riwayatnya tetap tersimpan.' };
}

export async function verifyField(fieldId, prev, fd) {
  const area = s(fd, 'area').replace(',', '.');
  const status = s(fd, 'status') || 'terverifikasi';
  const { error } = await rpc('rbr_verify_field', {
    p_id: fieldId, p_status: status, p_note: s(fd, 'note'),
    p_area: area ? Number(area) : null, p_unit: area ? s(fd, 'unit') : null,
  });
  if (error) return { error };
  refresh('/rt/sawah', '/sawah', '/rt/warga');
  const msg = status === 'terverifikasi'
    ? 'Sawah terverifikasi \u2014 siap dipakai warga untuk permintaan dan balasan.'
    : status === 'dalam_pemeriksaan'
      ? 'Sawah ditandai sedang diperiksa.'
      : 'Verifikasi dibatalkan; sawah perlu diperiksa ulang sebelum dipakai.';
  return { ok: msg };
}

// ---------------- Tarif & tarif selisih ----------------
export async function setRate(prev, fd) {
  const amount = Number(s(fd, 'amount').replace(/[^0-9]/g, ''));
  if (!amount) return { error: 'Isi nominal tarif (angka rupiah).' };
  const { error } = await rpc('rbr_set_rate', { p_amount: amount, p_unit: s(fd, 'unit'), p_note: s(fd, 'note') });
  if (error) return { error };
  refresh('/rt/tarif');
  return { ok: 'Tarif baru berlaku. Tarif selisih yang sudah ditetapkan tidak berubah.' };
}

export async function setAdjustment(obId, prev, fd) {
  const { error } = await rpc('rbr_set_adjustment', { p_ob: obId, p_note: s(fd, 'note'), p_reason: s(fd, 'reason') || null });
  if (error) return { error };
  refresh(`/kewajiban/${obId}`, '/rt/kewajiban');
  return { ok: 'Tarif selisih ditetapkan dan tercatat di akun kedua warga.' };
}

export async function setDebtValidity(prev, fd) {
  const days = Number(s(fd, 'days').replace(/[^0-9]/g, ''));
  if (!days) return { error: 'Isi masa berlaku utang (hari).' };
  const { error } = await rpc('rbr_set_debt_validity', { p_days: days });
  if (error) return { error };
  refresh('/rt/pekerjaan', '/rt');
  return { ok: `Masa berlaku utang diatur ${days} hari.` };
}

// ---------------- Pendaftar ----------------
export async function decideApplication(appId, requestId, prev, fd) {
  const accept = intent(fd) === 'terima';
  const { error } = await rpc('rbr_decide_application', { p_application: appId, p_accept: accept, p_note: s(fd, 'note') });
  if (error) return { error };
  refresh(`/permintaan/${requestId}`);
  return { ok: accept ? 'Pendaftar diterima sebagai peserta. Begitu lengkap, kegiatan otomatis terjadwal.' : 'Pendaftar ditolak.' };
}

// ---------------- Akses penuh Admin (hapus permanen, selalu dikonfirmasi di layar) ----------------
export async function adminDeleteRequest(requestId, prev, fd) {
  const reason = fd && typeof fd.get === 'function' ? s(fd, 'reason') : '';
  const { error } = await rpc('rbr_admin_delete_request', { p_request: requestId, p_reason: reason || null });
  if (error) return { error };
  refresh('/rt/kegiatan', '/rt');
  redirect('/rt/kegiatan?pesan=dihapus');
}

export async function adminCloseObligation(obId, prev, fd) {
  const { error } = await rpc('rbr_admin_close_obligation', { p_ob: obId, p_note: s(fd, 'note') || null });
  if (error) return { error };
  refresh(`/kewajiban/${obId}`, '/rt/kewajiban');
  return { ok: 'Kewajiban ditandai lunas oleh Admin.' };
}

export async function adminDeleteObligation(obId, prev, fd) {
  const reason = fd && typeof fd.get === 'function' ? s(fd, 'reason') : '';
  const { error } = await rpc('rbr_admin_delete_obligation', { p_ob: obId, p_reason: reason || null });
  if (error) return { error };
  refresh('/rt/kewajiban', '/rt');
  redirect('/rt/kewajiban?pesan=dihapus');
}

export async function adminDeleteReport(reportId) {
  const supabase = await createClient();
  const { data: paths, error } = await supabase.rpc('rbr_admin_delete_report', { p_report: reportId });
  if (error) return { error: pesanError(error) };
  if (paths?.length) await supabase.storage.from('bukti-laporan').remove(paths);
  refresh('/rt/laporan', '/rt');
  redirect('/rt/laporan?pesan=dihapus');
}

export async function adminUpdateField(fieldId, prev, fd) {
  const area = Number(s(fd, 'area').replace(',', '.'));
  if (!(area > 0)) return { error: 'Isi luas sawah dengan angka lebih dari 0.' };
  const { error } = await rpc('rbr_admin_update_field', {
    p_id: fieldId, p_label: s(fd, 'label'), p_area: area, p_unit: s(fd, 'unit'), p_location: s(fd, 'location'),
  });
  if (error) return { error };
  refresh('/rt/sawah', '/sawah');
  return { ok: 'Data sawah diperbarui dan tercatat di riwayat.' };
}

export async function adminDeleteField(fieldId) {
  const { error } = await rpc('rbr_admin_delete_field', { p_id: fieldId });
  if (error) return { error };
  refresh('/rt/sawah', '/sawah');
  return { ok: 'Bidang sawah dihapus.' };
}

export async function adminUpdateWarga(userId, prev, fd) {
  const { error } = await rpc('rbr_admin_update_warga', {
    p_user: userId, p_full_name: s(fd, 'full_name'), p_nik: s(fd, 'nik'), p_phone: s(fd, 'phone'),
    p_address: s(fd, 'address'), p_rt: s(fd, 'rt_id') || null,
  });
  if (error) return { error };
  refresh('/rt/warga');
  return { ok: 'Data warga diperbarui.' };
}

export async function adminDeleteWarga(userId, avatarPath) {
  const supabase = await createClient();
  const { error } = await supabase.rpc('rbr_admin_delete_warga', { p_user: userId });
  if (error) return { error: pesanError(error) };
  if (avatarPath) await supabase.storage.from('foto-profil').remove([avatarPath]);
  refresh('/rt/warga', '/rt/sawah', '/rt');
  return { ok: 'Akun warga dan seluruh datanya dihapus permanen.' };
}

// Peserta balasan keluar sebelum kegiatan terjadwal (tanpa ganti rugi bila tanggal pernah diganti)
export async function balasanLeave(requestId, prev, fd) {
  const { data, error } = await rpc('rbr_balasan_leave', { p_request: requestId, p_note: s(fd, 'note') || null });
  if (error) return { error };
  refresh(`/permintaan/${requestId}`, '/kewajiban', '/pembayaran');
  return { ok: data === 'dilepas'
    ? 'Anda keluar tanpa ganti rugi. Utang balasan Anda menunggu permintaan berikutnya.'
    : 'Anda keluar dan tercatat wajib membayar ganti rugi. Lihat menu Pembayaran.' };
}
