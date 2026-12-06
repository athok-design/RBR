-- =====================================================================
-- 0034:
-- * requests.rescheduled: true bila tanggal/jam permintaan yang sudah terbit
--   pernah diganti. Peserta balasan yang MENOLAK jadwal permintaan seperti itu
--   tidak kena ganti rugi: ia keluar, utang balasannya menunggu permintaan
--   berikutnya dari penerima.
-- * Pemohon tidak perlu mencentang kesediaan membalas: menerbitkan permintaan
--   berarti bersedia membalas (return_agreement diisi otomatis).
-- (Isi fungsi lengkap ada di database; lihat rbr_participant_consent & rbr_save_request.)
-- =====================================================================
alter table public.requests add column if not exists rescheduled boolean not null default false;

create or replace function rbr_private.mark_rescheduled() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status <> 'draft' and (new.date_start is distinct from old.date_start or new.work_time is distinct from old.work_time) then
    new.rescheduled := true;
  end if;
  return new;
end $$;
drop trigger if exists requests_mark_rescheduled on public.requests;
create trigger requests_mark_rescheduled before update of date_start, work_time on public.requests
  for each row execute function rbr_private.mark_rescheduled();
-- rbr_participant_consent: cabang peserta balasan menolak →
--   if requests.rescheduled then hapus peserta + rbr_private.unlink_return + audit 'balasan_dilepas'
--   else rbr_private.start_compensation (ganti rugi)
-- rbr_save_request: v_agree selalu true
