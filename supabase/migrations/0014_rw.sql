-- =====================================================================
-- Rakyat Bantu Rakyat — 0014 RW: setiap RT punya RW.
-- Tampilan RT di seluruh aplikasi memakai kolom "label" = "RT 01 / RW 02".
-- =====================================================================

alter table public.rt_units add column rw text
  check (rw is null or char_length(rw) between 1 and 10);
alter table public.rt_units add column label text
  generated always as (name || coalesce(' / RW ' || nullif(rw, ''), '')) stored;

-- RT boleh bernama sama di RW berbeda dalam satu dusun
alter table public.rt_units drop constraint rt_units_dusun_nama_unik;
alter table public.rt_units add constraint rt_units_dusun_rw_nama_unik unique nulls not distinct (village_id, hamlet_id, rw, name);

-- ---------- Kelola RT + RW (Admin) ----------
drop function if exists public.rbr_save_rt(uuid, uuid, text);
create or replace function public.rbr_save_rt(p_id uuid, p_hamlet uuid, p_rw text, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_id uuid := p_id; v_name text := trim(p_name);
  v_rw text := nullif(trim(regexp_replace(coalesce(p_rw, ''), '^\s*rw\.?\s*', '', 'i')), '');
begin
  if v_me.role <> 'admin_rt' then perform rbr_private.fail('Hanya Admin yang dapat mengatur RT.'); end if;
  if not exists (select 1 from public.hamlets where id = p_hamlet and village_id = v_me.village_id) then
    perform rbr_private.fail('Pilih dusun untuk RT ini.');
  end if;
  if v_rw is null or char_length(v_rw) > 10 then perform rbr_private.fail('Isi nomor RW, mis. "02".'); end if;
  if char_length(coalesce(v_name,'')) < 1 or char_length(v_name) > 40 then perform rbr_private.fail('Nama RT 1–40 karakter, mis. "RT 03".'); end if;
  if exists (select 1 from public.rt_units where hamlet_id = p_hamlet and lower(name) = lower(v_name)
             and lower(coalesce(rw,'')) = lower(v_rw) and id is distinct from v_id) then
    perform rbr_private.fail('RT dengan nama ini sudah ada di RW tersebut.');
  end if;
  if v_id is null then
    insert into public.rt_units (village_id, hamlet_id, rw, name) values (v_me.village_id, p_hamlet, v_rw, v_name) returning id into v_id;
    perform rbr_private.audit('wilayah', v_id, 'rt_ditambahkan', v_name || ' / RW ' || v_rw);
  else
    update public.rt_units set name = v_name, rw = v_rw, hamlet_id = p_hamlet where id = v_id and village_id = v_me.village_id;
    if not found then perform rbr_private.fail('RT tidak ditemukan.'); end if;
    perform rbr_private.audit('wilayah', v_id, 'rt_diubah', v_name || ' / RW ' || v_rw);
  end if;
  return v_id;
end $$;
revoke all on function public.rbr_save_rt(uuid,uuid,text,text) from public, anon;
grant execute on function public.rbr_save_rt(uuid,uuid,text,text) to authenticated;

-- ---------- Profil sendiri: rt_name = "RT xx / RW yy" ----------
create or replace function public.rbr_my_profile() returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(p) || jsonb_build_object(
    'rt_name', coalesce(rt.label, case when p.role = 'admin_rt' then 'Semua RT/RW' end),
    'rw', rt.rw,
    'village_name', v.name)
  from public.profiles p
  join public.villages v on v.id = p.village_id
  left join public.rt_units rt on rt.id = p.rt_id
  where p.id = (select auth.uid())
$$;

-- ---------- Daftar warga untuk Admin ----------
create or replace function public.rbr_admin_warga() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me();
begin
  if v_me.role <> 'admin_rt' then perform rbr_private.fail('Hanya Admin.'); end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name, 'nik', p.nik, 'username', p.username,
             'status', p.status, 'created_at', p.created_at, 'rt_name', rt.label, 'rw', rt.rw, 'hamlet_name', h.name,
             'avatar_path', p.avatar_path, 'phone', p.phone)
           order by (p.status = 'pending') desc, p.full_name)
    from public.profiles p left join public.rt_units rt on rt.id = p.rt_id left join public.hamlets h on h.id = rt.hamlet_id
    where p.role = 'warga' and p.village_id = v_me.village_id and rbr_private.manages_rt(p.rt_id)), '[]'::jsonb);
end $$;

-- ---------- Lokasi otomatis permintaan: pakai "RT / RW" ----------
do $$
declare def text;
begin
  select pg_get_functiondef('public.rbr_save_request(uuid,jsonb,boolean,uuid[])'::regprocedure) into def;
  def := replace(def, 'select name into v_rtname from public.rt_units', 'select label into v_rtname from public.rt_units');
  execute def;
end $$;

-- Pesan validasi sawah ikut menyebut RW
do $$
declare def text;
begin
  select pg_get_functiondef('public.rbr_save_field(uuid,text,uuid,numeric,text,text)'::regprocedure) into def;
  execute replace(def, 'Pilih dusun dan RT lokasi sawah.', 'Pilih dusun, RW, dan RT lokasi sawah.');
end $$;
