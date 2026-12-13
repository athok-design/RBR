// Label teks bahasa sehari-hari untuk setiap kode di database.
// tone: green (positif), yellow (perlu tindakan), red (masalah), gray (netral/selesai), brown (kategori)

export const WORK_TYPES = {
  olah_lahan: 'Olah lahan',
  tanam: 'Tanam',
  rawat: 'Rawat',
  panen: 'Panen',
  lainnya: 'Lainnya',
};

// Jenis pekerjaan kini dikelola Admin (tabel work_types) dan disimpan sebagai nama.
// Kode lama (tanam, panen, …) tetap diterjemahkan agar catatan lama terbaca.
export function workLabel(v) {
  return WORK_TYPES[v] || v || '—';
}

export const REQUEST_STATUS = {
  draft: ['Draf (belum terbit)', 'gray'],
  open: ['Mencari pembantu', 'green'],
  selection: ['Mencari pengganti peserta', 'yellow'],
  scheduled: ['Terjadwal', 'green'],
  in_progress: ['Sedang dikerjakan', 'green'],
  completed: ['Selesai dikerjakan', 'gray'],
  cancelled: ['Dibatalkan', 'red'],
  expired: ['Kedaluwarsa', 'red'],
};

export const ACTIVITY_STATUS = {
  awaiting_participant_consent: ['Menunggu pengganti peserta', 'yellow'],
  scheduled: ['Terjadwal', 'green'],
  in_progress: ['Sedang dikerjakan', 'green'],
  awaiting_completion_confirmation: ['Menunggu konfirmasi pemohon', 'yellow'],
  completed: ['Selesai dikerjakan', 'gray'],
  cancelled: ['Dibatalkan', 'red'],
};

export const CONSENT_STATUS = {
  pending: ['Menunggu', 'yellow'],
  agreed: ['Setuju', 'green'],
  rejected: ['Menolak', 'red'],
};

export const OBLIGATION_STATUS = {
  recorded: ['Menunggu permintaan penerima', 'yellow'],
  awaiting_schedule: ['Menunggu permintaan penerima', 'yellow'],
  scheduled: ['Terjadwal', 'green'],
  in_progress: ['Sedang dikerjakan', 'green'],
  awaiting_confirmation: ['Menunggu konfirmasi', 'yellow'],
  awaiting_payment: ['Menunggu bayar selisih', 'yellow'],
  compensation_proposed: ['Ganti rugi', 'yellow'],
  awaiting_party_consent: ['Ganti rugi', 'yellow'],
  awaiting_recipient_confirmation: ['Menunggu ganti rugi diterima', 'yellow'],
  fulfilled: ['Selesai', 'gray'],
};

export const COMP_STATUS = {
  awaiting_party_consent: ['Menunggu persetujuan pihak lain', 'yellow'],
  awaiting_recipient_confirmation: ['Menunggu uang diterima', 'yellow'],
  received: ['Uang sudah diterima', 'green'],
  rejected: ['Tidak disepakati', 'gray'],
};

export const REPORT_CATEGORY = {
  luas_sawah: 'Luas sawah salah',
  tidak_membalas: 'Tidak bisa / tidak mau membalas bantuan',
  lainnya: 'Masalah lain',
  sengketa_kehadiran: 'Sanggahan kehadiran',
};

export const FIELD_STATUS = {
  belum_diverifikasi: ['Belum diverifikasi', 'yellow'],
  dalam_pemeriksaan: ['Dalam pemeriksaan', 'brown'],
  terverifikasi: ['Terverifikasi', 'green'],
};

export const APPLICATION_STATUS = {
  pending: ['Menunggu persetujuan', 'yellow'],
  accepted: ['Diterima', 'green'],
  rejected: ['Ditolak', 'red'],
  withdrawn: ['Dibatalkan', 'gray'],
};

export const UNITS = ['m²', 'ha'];
export const RATE_UNIT_LABEL = { ha: 'per hektare (ha)', 'm²': 'per meter persegi (m²)' };

export const REPORT_STATUS = {
  submitted: ['Baru', 'red'],
  under_rt_review: ['Diproses', 'yellow'],
  forwarded_lurah: ['Diteruskan ke Lurah', 'brown'],
  resolved_rt: ['Selesai', 'gray'],
};
// Laporan yang masih perlu ditangani / yang sudah selesai
export const REPORT_OPEN = ['submitted', 'under_rt_review', 'forwarded_lurah'];
export const REPORT_DONE = ['resolved_rt'];

export const MEDIATION_TYPE = {
  catatan: 'Tindak lanjut',
  hasil: 'Hasil penyelesaian',
};

// Kalimat garis waktu dari audit_events.action
export const AUDIT_TEXT = {
  dibuat_draf: 'Membuat draf permintaan',
  diubah: 'Mengubah rincian permintaan',
  diterbitkan: 'Menerbitkan permintaan',
  dibatalkan: 'Membatalkan permintaan',
  kedaluwarsa: 'Jadwal terlewat sebelum peserta lengkap/setuju — permintaan kedaluwarsa',
  dibuka_kembali: 'Tanggal diganti — permintaan dibuka lagi',
  pendaftaran_masuk: 'Mendaftar sebagai calon peserta',
  pendaftaran_dibatalkan: 'Membatalkan pendaftaran',
  sawah_pembantu_dipilih: 'Pembantu memilih sawah yang dibantu balik',
  jadwal_diajukan: 'Pemohon mengajukan peserta & jadwal',
  rincian_diubah: 'Rincian diubah — peserta perlu menyetujui ulang',
  peserta_setuju: 'Peserta menyetujui rincian',
  peserta_menolak: 'Peserta menolak rincian',
  kegiatan_terjadwal: 'Semua peserta setuju — kegiatan terjadwal',
  pemohon_konfirmasi_terlaksana: 'Pemohon mengonfirmasi kegiatan terlaksana',
  admin_rt_konfirmasi_terlaksana: 'Admin mengonfirmasi kegiatan terlaksana',
  kegiatan_selesai: 'Kegiatan selesai — utang balasan dicatat',
  kewajiban_tercatat: 'Utang bantuan balasan tercatat',
  balasan_ditautkan: 'Masuk otomatis sebagai peserta balasan di permintaan penerima',
  jadwal_diusulkan: 'Mengusulkan jadwal balasan',
  jadwal_ulang_diajukan: 'Mengajukan jadwal ulang',
  jadwal_disepakati: 'Jadwal balasan disepakati',
  ditandai_selesai: 'Menandai bantuan balasan sudah dikerjakan',
  kewajiban_terpenuhi: 'Kewajiban selesai',
  konfirmasi_ditolak: 'Penerima menyatakan belum sesuai',
  kompensasi_diusulkan: 'Mengusulkan uang pengganti',
  kompensasi_disepakati: 'Uang pengganti disepakati kedua pihak',
  kompensasi_ditolak: 'Usulan uang pengganti tidak disepakati',
  kompensasi_diterima: 'Penerima mengonfirmasi ganti rugi sudah diterima',
  ditutup_admin: 'Kewajiban ditandai lunas oleh Admin',
  balasan_dilepas: 'Peserta balasan tidak bisa hadir (tanggal pernah diganti) — tanpa ganti rugi, menunggu permintaan berikutnya',
  data_diubah_admin: 'Data warga diubah Admin',
  ganti_rugi_ditetapkan: 'Tidak bisa membalas — ganti rugi sesuai ketentuan Admin',
  peserta_balasan_ganti_rugi: 'Peserta balasan menolak jadwal dan membayar ganti rugi — pilih pengganti',
  laporan_dikirim: 'Mengirim laporan ke Admin',
  bukti_ditambahkan: 'Menambahkan bukti',
  tanggapan_pihak: 'Pihak terkait memberi tanggapan',
  pendaftar_diterima: 'Pemohon menerima pendaftar',
  pendaftar_ditolak: 'Pemohon menolak pendaftar',
  penyesuaian_ditetapkan: 'Tarif selisih dihitung dan dicatat',
  penyesuaian_dikoreksi: 'Admin mengoreksi tarif selisih',
  selisih_diterima: 'Uang tarif selisih sudah diterima',
  balasan_dikonfirmasi: 'Penerima mengonfirmasi bantuan balasan sudah dikerjakan',
  sawah_ditambahkan: 'Menambahkan data sawah',
  sawah_diubah: 'Mengubah data sawah',
  sawah_terverifikasi: 'Admin mengoreksi luas sawah',
  sawah_dalam_pemeriksaan: 'Data sawah dalam pemeriksaan',
  sawah_belum_diverifikasi: 'Status sawah dikembalikan ke belum diverifikasi',
  tarif_ditetapkan: 'Tarif acuan ditetapkan',
  tarif_diaktifkan: 'Tarif diaktifkan',
  tarif_dinonaktifkan: 'Tarif dinonaktifkan',
  status_active: 'Akun diverifikasi Admin',
  status_inactive: 'Akun dinonaktifkan Admin',
};

export function auditText(action) {
  if (AUDIT_TEXT[action]) return AUDIT_TEXT[action];
  const [type] = action.split('_');
  if (MEDIATION_TYPE[type]) return `${MEDIATION_TYPE[type]} oleh Admin`;
  return action.replaceAll('_', ' ');
}

export function statusOf(map, code) {
  const v = map[code];
  return v ? { label: v[0], tone: v[1] } : { label: code, tone: 'gray' };
}
