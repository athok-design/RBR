-- 0032: Tanggal & jam kegiatan diisi SEKALI saat membuat permintaan.
-- Saat memilih peserta, jadwal otomatis memakai tanggal & jam permintaan.
alter table public.requests add column if not exists work_time time not null default '07:00';

do $$
declare def text;
begin
  select pg_get_functiondef('public.rbr_save_request(uuid,jsonb,boolean)'::regprocedure) into def;
  def := replace(def, $q$date_end = nullif(p_data->>'date_end','')::date,$q$,
    $q$date_end = nullif(p_data->>'date_start','')::date,
    work_time = coalesce(nullif(p_data->>'work_time','')::time, time '07:00'),$q$);
  if position('work_time = coalesce' in def) = 0 then raise exception 'rbr_save_request tidak berubah'; end if;
  execute def;
end $$;

update public.requests set date_end = date_start where date_start is not null and status in ('draft','open');
