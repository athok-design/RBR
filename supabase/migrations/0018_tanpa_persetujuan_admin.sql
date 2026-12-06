-- Rakyat Bantu Rakyat — 0018 Kegiatan tidak perlu persetujuan Admin:
-- begitu pemohon dan semua peserta setuju, kegiatan langsung terjadwal.
do $$
declare def text;
begin
  select pg_get_functiondef('public.rbr_participant_consent(uuid,boolean,text)'::regprocedure) into def;
  def := replace(def, $q$update public.activities set status = 'awaiting_rt_review' where id = p_activity;
    perform rbr_private.audit('activity', p_activity, 'menunggu_admin_rt');$q$,
    $q$update public.activities set status = 'scheduled' where id = p_activity;
    perform rbr_private.audit('activity', p_activity, 'jadwal_disepakati');$q$);
  execute def;
end $$;
update public.activities set status = 'scheduled' where status = 'awaiting_rt_review';

-- 0018b: status permintaan ikut menjadi "scheduled"
do $$
declare def text;
begin
  select pg_get_functiondef('public.rbr_participant_consent(uuid,boolean,text)'::regprocedure) into def;
  def := replace(def, $q$update public.activities set status = 'scheduled' where id = p_activity;$q$,
    $q$update public.activities set status = 'scheduled' where id = p_activity;
    update public.requests set status = 'scheduled' where id = v_a.request_id;$q$);
  execute def;
end $$;
update public.requests r set status = 'scheduled'
  where exists (select 1 from public.activities a where a.request_id = r.id and a.status = 'scheduled') and r.status in ('open','invited','selection');
