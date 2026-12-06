-- =====================================================================
-- Rakyat Bantu Rakyat — 0013 Dusun & RT dikelola Admin, Nomor WhatsApp
-- wajib (dapat dihubungi sesama warga desa), alamat = dusun + RT.
-- =====================================================================

-- RT boleh bernama sama di dusun berbeda (mis. "RT 01" di tiap dusun)
alter table public.rt_units drop constraint rt_units_village_id_name_key;
alter table public.rt_units add constraint rt_units_dusun_nama_unik unique (village_id, hamlet_id, name);
alter table public.rt_units add constraint rt_units_name_len check (char_length(name) between 1 and 40);
alter table public.hamlets add constraint hamlets_name_len check (char_length(name) between 2 and 60);

alter table public.audit_events drop constraint audit_events_object_type_check;
alter table public.audit_events add constraint audit_events_object_type_check check (object_type in
  ('profile','request','activity','obligation','compensation','report','field','rate','work_type','wilayah'));

-- ---------- Kelola dusun & RT (Admin) ----------
create or replace function public.rbr_save_hamlet(p_id uuid, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_id uuid := p_id; v_name text := trim(p_name);
begin
  if v_me.role <> 'admin_rt' then perform rbr_private.fail('Hanya Admin yang dapat mengatur dusun.'); end if;
  if char_length(coalesce(v_name,'')) < 2 or char_length(v_name) > 60 then perform rbr_private.fail('Nama dusun 2–60 karakter.'); end if;
  if exists (select 1 from public.hamlets where village_id = v_me.village_id and lower(name) = lower(v_name) and id is distinct from v_id) then
    perform rbr_private.fail('Dusun dengan nama ini sudah ada.');
  end if;
  if v_id is null then
    insert into public.hamlets (village_id, name) values (v_me.village_id, v_name) returning id into v_id;
    perform rbr_private.audit('wilayah', v_id, 'dusun_ditambahkan', v_name);
  else
    update public.hamlets set name = v_name where id = v_id and village_id = v_me.village_id;
    if not found then perform rbr_private.fail('Dusun tidak ditemukan.'); end if;
    perform rbr_private.audit('wilayah', v_id, 'dusun_diubah', v_name);
  end if;
  return v_id;
end $$;

create or replace function public.rbr_save_rt(p_id uuid, p_hamlet uuid, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_id uuid := p_id; v_name text := trim(p_name);
begin
  if v_me.role <> 'admin_rt' then perform rbr_private.fail('Hanya Admin yang dapat mengatur RT.'); end if;
  if not exists (select 1 from public.hamlets where id = p_hamlet and village_id = v_me.village_id) then
    perform rbr_private.fail('Pilih dusun untuk RT ini.');
  end if;
  if char_length(coalesce(v_name,'')) < 1 or char_length(v_name) > 40 then perform rbr_private.fail('Nama RT 1–40 karakter, mis. "RT 03".'); end if;
  if exists (select 1 from public.rt_units where hamlet_id = p_hamlet and lower(name) = lower(v_name) and id is distinct from v_id) then
    perform rbr_private.fail('RT dengan nama ini sudah ada di dusun tersebut.');
  end if;
  if v_id is null then
    insert into public.rt_units (village_id, hamlet_id, name) values (v_me.village_id, p_hamlet, v_name) returning id into v_id;
    perform rbr_private.audit('wilayah', v_id, 'rt_ditambahkan', v_name);
  else
    update public.rt_units set name = v_name, hamlet_id = p_hamlet where id = v_id and village_id = v_me.village_id;
    if not found then perform rbr_private.fail('RT tidak ditemukan.'); end if;
    perform rbr_private.audit('wilayah', v_id, 'rt_diubah', v_name);
  end if;
  return v_id;
end $$;

-- Hapus hanya bila belum dipakai (warga, sawah, permintaan, laporan)
create or replace function public.rbr_delete_wilayah(p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me();
begin
  if v_me.role <> 'admin_rt' then perform rbr_private.fail('Hanya Admin yang dapat menghapus dusun/RT.'); end if;
  if p_kind = 'rt' then
    if exists (select 1 from public.profiles where rt_id = p_id) or exists (select 1 from public.farm_fields where rt_id = p_id)
       or exists (select 1 from public.requests where rt_id = p_id) or exists (select 1 from public.reports where rt_id = p_id) then
      perform rbr_private.fail('RT ini sudah dipakai warga/sawah/permintaan sehingga tidak dapat dihapus. Ubah namanya saja.');
    end if;
    delete from public.rt_units where id = p_id and village_id = v_me.village_id;
    if not found then perform rbr_private.fail('RT tidak ditemukan.'); end if;
  elsif p_kind = 'dusun' then
    if exists (select 1 from public.rt_units where hamlet_id = p_id) then
      perform rbr_private.fail('Hapus atau pindahkan dulu semua RT di dusun ini.');
    end if;
    delete from public.hamlets where id = p_id and village_id = v_me.village_id;
    if not found then perform rbr_private.fail('Dusun tidak ditemukan.'); end if;
  else
    perform rbr_private.fail('Jenis wilayah tidak dikenal.');
  end if;
  perform rbr_private.audit('wilayah', p_id, p_kind || '_dihapus');
end $$;

-- ---------- Nomor WhatsApp ----------
-- Disimpan dalam format 62xxxxxxxxxx (8–13 digit setelah 62)
create or replace function rbr_private.norm_wa(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := regexp_replace(coalesce(p,''), '[^0-9]', '', 'g');
begin
  if v like '0%' then v := '62' || substr(v, 2);
  elsif v like '8%' then v := '62' || v; end if;
  if v !~ '^628[0-9]{7,11}$' then return null; end if;
  return v;
end $$;

create or replace function public.rbr_register_warga(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := gen_random_uuid();
  v_user text := lower(trim(p->>'username'));
  v_nik text := regexp_replace(coalesce(p->>'nik',''), '\s', '', 'g');
  v_pass text := coalesce(p->>'password','');
  v_wa text := rbr_private.norm_wa(p->>'phone');
  v_email text;
begin
  if char_length(coalesce(trim(p->>'full_name'),'')) < 2 then perform rbr_private.fail('Nama lengkap minimal 2 huruf.'); end if;
  if v_nik !~ '^[0-9]{16}$' then perform rbr_private.fail('NIK harus 16 digit angka.'); end if;
  if v_wa is null then perform rbr_private.fail('Nomor WhatsApp tidak valid. Contoh: 081234567890.'); end if;
  if v_user !~ '^[a-z0-9_.]{3,30}$' then
    perform rbr_private.fail('Username 3–30 karakter: huruf kecil, angka, titik, atau garis bawah (tanpa spasi).');
  end if;
  if char_length(v_pass) < 8 then perform rbr_private.fail('Kata sandi minimal 8 karakter.'); end if;
  if exists (select 1 from public.profiles where nik = v_nik) then
    perform rbr_private.fail('NIK ini sudah terdaftar. Hubungi Admin bila merasa belum pernah mendaftar.');
  end if;
  v_email := v_user || '@warga.rbr.test';
  if exists (select 1 from public.profiles where username = v_user) or exists (select 1 from auth.users where email = v_email) then
    perform rbr_private.fail('Username sudah dipakai. Pilih username lain.');
  end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    extensions.crypt(v_pass, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    (p - 'password' - 'address') || jsonb_build_object('nik', v_nik, 'username', v_user, 'phone', v_wa),
    now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text,
    jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), 'email', null, now(), now());
end $$;

-- Ubah nomor WA sendiri (warga wajib punya nomor yang valid)
create or replace function public.rbr_update_profile(p_name text, p_phone text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_wa text := rbr_private.norm_wa(p_phone);
begin
  if char_length(coalesce(trim(p_name),'')) < 2 then perform rbr_private.fail('Nama minimal 2 huruf.'); end if;
  if v_me.role = 'warga' and v_wa is null then perform rbr_private.fail('Nomor WhatsApp wajib diisi dengan benar. Contoh: 081234567890.'); end if;
  if v_me.role <> 'warga' and coalesce(trim(p_phone),'') <> '' and v_wa is null then
    perform rbr_private.fail('Nomor WhatsApp tidak valid. Contoh: 081234567890.');
  end if;
  update public.profiles set full_name = left(trim(p_name), 80), phone = v_wa where id = v_me.id;
end $$;

-- Kontak WA: sesama pengguna aktif di desa yang sama boleh melihat (untuk negosiasi lewat WA)
create or replace function public.rbr_get_contact(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_t public.profiles;
begin
  select * into v_t from public.profiles where id = p_user;
  if v_t.id is null or v_me.id is null or v_me.status <> 'active' then return null; end if;
  if not (p_user = v_me.id or (v_t.village_id = v_me.village_id and v_t.status = 'active') or rbr_private.manages_rt(v_t.rt_id)) then
    return null;
  end if;
  return jsonb_build_object('phone', v_t.phone);
end $$;

create or replace function public.rbr_contacts(p_users uuid[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me();
begin
  if v_me.id is null or v_me.status <> 'active' then return '{}'::jsonb; end if;
  return coalesce((select jsonb_object_agg(t.id, t.phone) from public.profiles t
    where t.id = any(p_users) and t.phone is not null and t.village_id = v_me.village_id
      and (t.status = 'active' or rbr_private.manages_rt(t.rt_id))), '{}'::jsonb);
end $$;

-- Daftar warga untuk Admin: tambah nama dusun
create or replace function public.rbr_admin_warga() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me();
begin
  if v_me.role <> 'admin_rt' then perform rbr_private.fail('Hanya Admin.'); end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name, 'nik', p.nik, 'username', p.username,
             'status', p.status, 'created_at', p.created_at, 'rt_name', rt.name, 'hamlet_name', h.name,
             'avatar_path', p.avatar_path, 'phone', p.phone)
           order by (p.status = 'pending') desc, p.full_name)
    from public.profiles p left join public.rt_units rt on rt.id = p.rt_id left join public.hamlets h on h.id = rt.hamlet_id
    where p.role = 'warga' and p.village_id = v_me.village_id and rbr_private.manages_rt(p.rt_id)), '[]'::jsonb);
end $$;

-- Alamat teks & patokan tidak lagi diubah dari aplikasi (alamat = dusun + RT)
revoke update (address, address_note, phone) on public.profiles from authenticated;

revoke all on function public.rbr_save_hamlet(uuid,text), public.rbr_save_rt(uuid,uuid,text), public.rbr_delete_wilayah(text,uuid),
  public.rbr_update_profile(text,text), public.rbr_contacts(uuid[]) from public, anon;
grant execute on function public.rbr_save_hamlet(uuid,text), public.rbr_save_rt(uuid,uuid,text), public.rbr_delete_wilayah(text,uuid),
  public.rbr_update_profile(text,text), public.rbr_contacts(uuid[]) to authenticated;
