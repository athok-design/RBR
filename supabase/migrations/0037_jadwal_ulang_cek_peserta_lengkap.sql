-- 0037: Setelah permintaan dibuka lagi (kedaluwarsa → ganti tanggal), diubah rinciannya,
-- atau Admin mengubah jumlah orang, sistem mengecek ulang: bila peserta sudah pas,
-- kegiatan langsung terjadwal (rbr_private.auto_schedule).
-- Juga memperbaiki permintaan yang sudah lengkap tapi belum terjadwal.
-- (Patch diterapkan ke rbr_save_request & rbr_save_work_type di database.)
select rbr_private.auto_schedule(r.id) from public.requests r
where r.status in ('open','selection')
  and (select count(*) from public.applications a where a.request_id = r.id and a.status = 'accepted') = r.capacity;
