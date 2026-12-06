-- =====================================================================
-- 0023: Bersihkan sisa fitur lama.
-- * Tahap pemeriksaan Admin pada kegiatan (sudah tidak dipakai sejak 0018).
-- * Tombol aktif/nonaktif tarif: kini hanya satu tarif aktif (rbr_set_rate
--   otomatis menggantikan tarif lama).
-- =====================================================================

update public.activities set status = 'scheduled' where status = 'awaiting_rt_review';
alter table public.activities drop constraint if exists activities_status_check;
alter table public.activities add constraint activities_status_check check (status in (
  'awaiting_participant_consent','scheduled','in_progress','awaiting_completion_confirmation','completed','cancelled'));

drop function if exists public.rbr_rt_review(uuid, boolean, text);
drop function if exists public.rbr_toggle_rate(uuid, boolean);
