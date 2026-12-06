-- =====================================================================
-- 0033: Permintaan kedaluwarsa.
-- Bila tanggal+jam permintaan sudah lewat dan kegiatan BELUM terjadwal
-- (peserta belum lengkap / belum semua setuju), permintaan otomatis
-- berstatus "expired". Pengajuan peserta yang menggantung dibatalkan.
-- Pemohon diberi tahu, lalu bisa mengganti tanggal lewat "Ubah rincian"
-- (permintaan terbuka lagi) atau membatalkannya.
-- Pemeriksaan dijalankan setiap halaman aplikasi dibuka (rbr_expire_overdue).
-- =====================================================================

alter table public.requests drop constraint if exists requests_status_check;
alter table public.requests add constraint requests_status_check check (status in
  ('draft','open','invited','selection','scheduled','in_progress','completed','cancelled','expired'));

create or replace function public.rbr_expire_overdue()
returns int language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_r record; v_n int := 0;
begin
  if v_me.id is null then return 0; end if;
  for v_r in
    select r.id from public.requests r
    where r.village_id = v_me.village_id and r.status in ('open','selection')
      and r.date_start is not null
      and ((r.date_start + r.work_time) at time zone 'Asia/Jakarta') < now()
      and not exists (select 1 from public.activities a where a.request_id = r.id
                      and a.status in ('scheduled','in_progress','awaiting_completion_confirmation','completed'))
    for update skip locked
  loop
    delete from public.activities where request_id = v_r.id and status = 'awaiting_participant_consent';
    update public.requests set status = 'expired' where id = v_r.id;
    perform rbr_private.audit('request', v_r.id, 'kedaluwarsa', 'Jadwal terlewat sebelum peserta lengkap/setuju');
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke execute on function public.rbr_expire_overdue() from public, anon;
grant execute on function public.rbr_expire_overdue() to authenticated;

-- Ubah rincian permintaan kedaluwarsa = buka lagi dengan tanggal baru
do $$
declare def text;
begin
  select pg_get_functiondef('public.rbr_save_request(uuid,jsonb,boolean)'::regprocedure) into def;
  def := replace(def,
    $q$if v_r.status not in ('draft','open') or exists$q$,
    $q$if v_r.status not in ('draft','open','expired') or exists$q$);
  def := replace(def,
    $q$  if p_publish and v_r.status = 'draft' then$q$,
    $q$  if v_r.status = 'expired' then
    if v_r.date_start is null or ((v_r.date_start + v_r.work_time) at time zone 'Asia/Jakarta') <= now() then
      perform rbr_private.fail('Pilih tanggal dan jam yang belum lewat.');
    end if;
    update public.requests set status = 'open' where id = v_id;
    perform rbr_private.audit('request', v_id, 'dibuka_kembali', null,
      jsonb_build_object('tanggal', v_r.date_start, 'jam', v_r.work_time));
    return v_id;
  end if;

  if p_publish and v_r.status = 'draft' then$q$);
  if position('dibuka_kembali' in def) = 0 or position($q$'draft','open','expired'$q$ in def) = 0 then
    raise exception 'rbr_save_request tidak berubah';
  end if;
  execute def;
end $$;
