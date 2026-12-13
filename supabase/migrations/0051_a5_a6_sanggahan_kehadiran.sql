-- 0051 A5+A6: peserta yang ditandai tidak hadir dapat menyanggah dalam 3 hari. Sanggahan menjadi
-- laporan kategori 'sengketa_kehadiran'. Admin memutus dalam SATU transaksi (peserta benar / pemohon
-- benar). Hapus permanen permintaan DITOLAK bila masih ada laporan/sanggahan yang belum selesai.
-- Diterapkan langsung ke project (apply_migration: a5_a6_sanggahan_kehadiran).
alter table public.reports drop constraint if exists reports_category_check;
alter table public.reports add constraint reports_category_check
  check (category in ('luas_sawah','tidak_membalas','lainnya','sengketa_kehadiran'));
-- Fungsi: rbr_dispute_attendance(p_activity,p_reason) -> uuid laporan;
--   rbr_resolve_dispute(p_report,p_peserta_benar,p_reason) -> menjalankan konsekuensi + tutup laporan;
--   rbr_admin_delete_request(p_request,p_reason) kini menolak bila ada laporan belum 'resolved_rt'.
-- Kategori 'sengketa_kehadiran' hanya dibuat sistem (tidak ada di daftar kategori laporan manual).
