-- =====================================================================
-- 0024: Jumlah orang (tenaga) ditetapkan Admin per jenis pekerjaan.
-- * Pemohon tidak lagi mengisi jumlah tenaga: capacity permintaan
--   = work_types.workers.
-- * Peserta kegiatan harus TEPAT sejumlah itu (tidak boleh kurang/lebih).
-- * Bila Admin mengubah jumlah orang, permintaan yang belum punya jadwal
--   ikut menyesuaikan.
-- =====================================================================

alter table public.work_types add column if not exists workers int not null default 1;
alter table public.work_types drop constraint if exists work_types_workers_check;
alter table public.work_types add constraint work_types_workers_check check (workers between 1 and 50);

-- ---------- Admin: simpan jenis pekerjaan + jumlah orang ----------
drop function if exists public.rbr_save_work_type(uuid, text, boolean);
create or replace function public.rbr_save_work_type(p_id uuid, p_name text, p_active boolean default true, p_workers int default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_id uuid := p_id; v_name text := trim(p_name);
begin
  if v_me.role <> 'admin_rt' then perform rbr_private.fail('Hanya Admin yang dapat mengatur jenis pekerjaan.'); end if;
  if char_length(coalesce(v_name,'')) < 2 or char_length(v_name) > 60 then perform rbr_private.fail('Nama pekerjaan 2–60 karakter.'); end if;
  if p_workers is not null and (p_workers < 1 or p_workers > 50) then perform rbr_private.fail('Jumlah orang 1–50.'); end if;
  if exists (select 1 from public.work_types where village_id = v_me.village_id and lower(name) = lower(v_name)
             and id is distinct from v_id) then
    perform rbr_private.fail('Jenis pekerjaan dengan nama ini sudah ada.');
  end if;
  if v_id is null then
    if p_workers is null then perform rbr_private.fail('Isi jumlah orang yang dibutuhkan.'); end if;
    insert into public.work_types (village_id, name, workers, created_by) values (v_me.village_id, v_name, p_workers, v_me.id) returning id into v_id;
    perform rbr_private.audit('work_type', v_id, 'pekerjaan_ditambahkan', v_name, jsonb_build_object('orang', p_workers));
  else
    update public.work_types set name = v_name, is_active = coalesce(p_active, is_active), workers = coalesce(p_workers, workers)
      where id = v_id and village_id = v_me.village_id;
    if not found then perform rbr_private.fail('Jenis pekerjaan tidak ditemukan.'); end if;
    if p_workers is not null then
      -- Permintaan yang belum dijadwalkan ikut memakai jumlah orang terbaru
      update public.requests r set capacity = p_workers
        where r.work_type_id = v_id and r.status in ('draft','open')
          and not exists (select 1 from public.activities a where a.request_id = r.id);
    end if;
    perform rbr_private.audit('work_type', v_id, case when p_active then 'pekerjaan_diubah' else 'pekerjaan_dinonaktifkan' end, v_name,
      case when p_workers is not null then jsonb_build_object('orang', p_workers) end);
  end if;
  return v_id;
end $$;
revoke execute on function public.rbr_save_work_type(uuid, text, boolean, int) from public, anon;
grant execute on function public.rbr_save_work_type(uuid, text, boolean, int) to authenticated;

-- ---------- Permintaan: jumlah tenaga dari jenis pekerjaan ----------
do $$
declare def text;
begin
  select pg_get_functiondef('public.rbr_save_request(uuid,jsonb,boolean)'::regprocedure) into def;
  def := replace(def, $q$capacity = nullif(p_data->>'capacity','')::int,$q$, $q$capacity = v_wt.workers,$q$);
  def := replace(def, $q$'Lengkapi kolom wajib: bidang sawah, jumlah tenaga, dan tanggal.'$q$, $q$'Lengkapi kolom wajib: bidang sawah dan tanggal.'$q$);
  if position('capacity = v_wt.workers' in def) = 0 then raise exception 'rbr_save_request tidak berubah'; end if;
  execute def;

  select pg_get_functiondef('public.rbr_propose_schedule(uuid,uuid[],timestamptz,text)'::regprocedure) into def;
  def := replace(def,
    $q$if v_n > v_r.capacity then perform rbr_private.fail(format('Peserta melebihi kebutuhan tenaga (%s orang).', v_r.capacity)); end if;$q$,
    $q$if v_n <> v_r.capacity then perform rbr_private.fail(format('Peserta harus tepat %s orang (ditetapkan Admin). Saat ini dipilih %s orang.', v_r.capacity, v_n)); end if;$q$);
  if position('harus tepat' in def) = 0 then raise exception 'rbr_propose_schedule tidak berubah'; end if;
  execute def;
end $$;
