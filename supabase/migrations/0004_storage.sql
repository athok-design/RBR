-- =====================================================================
-- Rakyat Bantu Rakyat — 0004 Storage privat untuk bukti laporan
-- Path berkas: <report_id>/<uuid acak>.<ext>  (tanpa nama/data pribadi)
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bukti-laporan', 'bukti-laporan', false, 5242880,
        array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;

-- Unggah: pelapor laporan tersebut atau petugas berwenang
create policy bukti_unggah on storage.objects for insert to authenticated with check (
  bucket_id = 'bukti-laporan'
  and exists (
    select 1 from public.reports r
    where r.id::text = (storage.foldername(name))[1]
      and (r.reporter_id = (select auth.uid()) or rbr_private.is_report_officer(r.id))
  )
);

-- Unduh/pratinjau (signed URL): hanya pihak terkait & petugas berwenang
create policy bukti_baca on storage.objects for select to authenticated using (
  bucket_id = 'bukti-laporan'
  and exists (
    select 1 from public.reports r
    where r.id::text = (storage.foldername(name))[1]
      and rbr_private.can_view_report(r.id)
  )
);
-- Tidak ada policy update/delete: bukti tidak dapat diubah/dihapus dari aplikasi.
