-- =====================================================================
-- Rakyat Bantu Rakyat — 0012 Revisi: 2 peran (Admin & Warga), akun warga
-- dengan NIK + username, foto profil, jenis pekerjaan dikelola Admin,
-- satuan luas m² & ha, konfirmasi selesai cukup oleh warga yang dibantu.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Bersihkan akun lama sesuai permintaan pemilik aplikasi:
--    akun Kades + 2 akun warga lama (belum punya NIK) beserta datanya.
-- ---------------------------------------------------------------------
do $$
declare v_ids uuid[];
begin
  select coalesce(array_agg(id), '{}') into v_ids from public.profiles where role in ('warga','kepala_desa');

  delete from public.obligation_adjustments;
  delete from public.compensation_agreements;
  delete from public.obligations;
  delete from public.participants;
  delete from public.activities;
  delete from public.applications;
  delete from public.request_invitees;
  delete from public.report_comments;
  delete from public.report_attachments;
  delete from public.mediation_entries;
  delete from public.reports;
  delete from public.requests;
  delete from public.farm_field_history;
  delete from public.farm_fields;
  delete from public.audit_events
    where actor_id = any(v_ids) or object_id = any(v_ids)
       or object_type in ('request','activity','obligation','compensation','report','field');
  delete from public.profiles where id = any(v_ids);
  delete from auth.users where id = any(v_ids);
end $$;

-- ---------------------------------------------------------------------
-- 2. Peran tinggal dua: warga & admin_rt (label "Admin")
-- ---------------------------------------------------------------------
alter table public.profiles drop constraint profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('warga','admin_rt'));
alter table public.profiles drop constraint rt_wajib_kecuali_petugas;
alter table public.profiles add constraint rt_wajib_kecuali_petugas check (role = 'admin_rt' or rt_id is not null);

-- ---------------------------------------------------------------------
-- 3. NIK, username, foto profil
-- ---------------------------------------------------------------------
alter table public.profiles add column nik text, add column username text, add column avatar_path text;
alter table public.profiles add constraint profiles_nik_check check (nik is null or nik ~ '^[0-9]{16}$');
alter table public.profiles add constraint profiles_username_check check (username is null or username ~ '^[a-z0-9_.]{3,30}$');
alter table public.profiles add constraint profiles_avatar_check check (avatar_path is null or char_length(avatar_path) <= 200);
create unique index profiles_nik_unik on public.profiles (nik) where nik is not null;
create unique index profiles_username_unik on public.profiles (username) where username is not null;
alter table public.profiles add constraint warga_wajib_nik check (role <> 'warga' or (nik is not null and username is not null));

-- username & foto boleh dilihat sesama pengguna; NIK TIDAK (hanya lewat fungsi Admin / profil sendiri)
grant select (username, avatar_path) on public.profiles to authenticated;

-- Pendaftaran warga: dipanggil dari server (anon). Tanpa email asli —
-- akun auth memakai alamat internal <username>@warga.rbr.test yang tidak pernah dikirimi email.
create or replace function public.rbr_register_warga(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := gen_random_uuid();
  v_user text := lower(trim(p->>'username'));
  v_nik text := regexp_replace(coalesce(p->>'nik',''), '\s', '', 'g');
  v_pass text := coalesce(p->>'password','');
  v_email text;
begin
  if char_length(coalesce(trim(p->>'full_name'),'')) < 2 then perform rbr_private.fail('Nama lengkap minimal 2 huruf.'); end if;
  if v_nik !~ '^[0-9]{16}$' then perform rbr_private.fail('NIK harus 16 digit angka.'); end if;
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
    (p - 'password') || jsonb_build_object('nik', v_nik, 'username', v_user),
    now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text,
    jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), 'email', null, now(), now());
end $$;
revoke all on function public.rbr_register_warga(jsonb) from public;
grant execute on function public.rbr_register_warga(jsonb) to anon, authenticated;

-- Trigger profil baru: simpan NIK & username; satuan luas m² / ha
create or replace function rbr_private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_rt uuid; v_village uuid; v_name text; v_frt uuid; v_area numeric; v_unit text; v_field uuid;
begin
  v_name := nullif(trim(new.raw_user_meta_data->>'full_name'), '');
  begin v_rt := (new.raw_user_meta_data->>'rt_id')::uuid; exception when others then v_rt := null; end;
  select village_id into v_village from public.rt_units where id = v_rt;
  if v_name is null or v_village is null then
    raise exception using message = 'Nama dan RT wajib diisi saat registrasi.';
  end if;
  insert into public.profiles (id, full_name, phone, address, village_id, rt_id, role, status, nik, username)
  values (new.id, left(v_name, 80), left(nullif(trim(new.raw_user_meta_data->>'phone'), ''), 20),
          left(nullif(trim(new.raw_user_meta_data->>'address'), ''), 200), v_village, v_rt, 'warga', 'pending',
          new.raw_user_meta_data->>'nik', new.raw_user_meta_data->>'username');

  begin
    v_frt := (new.raw_user_meta_data->>'field_rt_id')::uuid;
    v_area := (new.raw_user_meta_data->>'field_area')::numeric;
  exception when others then v_frt := null; v_area := null; end;
  v_unit := new.raw_user_meta_data->>'field_unit';
  if v_area > 0 and v_unit in ('m²','ha')
     and exists (select 1 from public.rt_units where id = v_frt and village_id = v_village) then
    insert into public.farm_fields (owner_id, label, rt_id, location_note, area_value, area_unit)
    values (new.id, 'Sawah 1', v_frt, left(nullif(trim(new.raw_user_meta_data->>'field_note'), ''), 200), v_area, v_unit)
    returning id into v_field;
    insert into public.farm_field_history (field_id, actor_id, action, new_data)
    values (v_field, new.id, 'dibuat_saat_registrasi', jsonb_build_object('luas', v_area, 'satuan', v_unit, 'rt_id', v_frt));
  end if;
  return new;
end $$;

-- Daftar warga untuk Admin (termasuk NIK — tidak dibuka lewat tabel)
create or replace function public.rbr_admin_warga() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me();
begin
  if v_me.role <> 'admin_rt' then perform rbr_private.fail('Hanya Admin.'); end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name, 'nik', p.nik, 'username', p.username,
             'status', p.status, 'created_at', p.created_at, 'rt_name', rt.name, 'avatar_path', p.avatar_path,
             'phone', p.phone, 'address', p.address)
           order by (p.status = 'pending') desc, p.full_name)
    from public.profiles p left join public.rt_units rt on rt.id = p.rt_id
    where p.role = 'warga' and p.village_id = v_me.village_id and rbr_private.manages_rt(p.rt_id)), '[]'::jsonb);
end $$;

-- Admin mengatur ulang kata sandi warga (warga tidak punya email untuk reset)
create or replace function public.rbr_admin_reset_password(p_user uuid, p_password text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_t public.profiles;
begin
  if v_me.role <> 'admin_rt' then perform rbr_private.fail('Hanya Admin yang dapat mengatur ulang kata sandi.'); end if;
  select * into v_t from public.profiles where id = p_user;
  if v_t.id is null or v_t.role <> 'warga' or not rbr_private.manages_rt(v_t.rt_id) then
    perform rbr_private.fail('Warga tidak ditemukan di wilayah Anda.');
  end if;
  if char_length(coalesce(p_password,'')) < 8 then perform rbr_private.fail('Kata sandi baru minimal 8 karakter.'); end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now()
    where id = p_user;
  delete from auth.refresh_tokens where user_id = p_user::text;
  delete from auth.sessions where user_id = p_user;
  perform rbr_private.audit('profile', p_user, 'sandi_diatur_ulang_admin');
end $$;

-- Foto profil: bucket publik, path <user_id>/<acak>.<ext>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('foto-profil', 'foto-profil', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy foto_unggah on storage.objects for insert to authenticated with check (
  bucket_id = 'foto-profil' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy foto_hapus on storage.objects for delete to authenticated using (
  bucket_id = 'foto-profil' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy foto_baca_sendiri on storage.objects for select to authenticated using (
  bucket_id = 'foto-profil' and (storage.foldername(name))[1] = (select auth.uid())::text);

create or replace function public.rbr_set_avatar(p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me();
begin
  if p_path is not null and (split_part(p_path, '/', 1) <> v_me.id::text or char_length(p_path) > 200) then
    perform rbr_private.fail('Berkas foto tidak valid.');
  end if;
  update public.profiles set avatar_path = p_path where id = v_me.id;
end $$;

-- ---------------------------------------------------------------------
-- 4. Satuan luas: hanya m² dan ha
-- ---------------------------------------------------------------------
alter table public.farm_fields drop constraint farm_fields_area_unit_check;
alter table public.farm_fields add constraint farm_fields_area_unit_check check (area_unit in ('m²','ha'));
alter table public.adjustment_rates drop constraint adjustment_rates_unit_check;
alter table public.adjustment_rates add constraint adjustment_rates_unit_check check (unit in ('m²','ha'));

do $$
declare f record; v_src text;
begin
  for f in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('rbr_save_field','rbr_verify_field','rbr_set_rate') loop
    v_src := pg_get_functiondef(f.oid);
    v_src := replace(v_src, $q$('m²','are','ha')$q$, $q$('m²','ha')$q$);
    v_src := replace(v_src, $q$('ha','are','m²')$q$, $q$('ha','m²')$q$);
    v_src := replace(v_src, 'Pilih satuan luas: m², are, atau ha.', 'Pilih satuan luas: m² atau ha.');
    v_src := replace(v_src, 'Pilih satuan tarif: per ha, per are, atau per m².', 'Pilih satuan tarif: per ha atau per m².');
    execute v_src;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 5. Jenis pekerjaan dikelola Admin
-- ---------------------------------------------------------------------
create table public.work_types (
  id uuid primary key default gen_random_uuid(),
  village_id uuid not null references public.villages(id),
  name text not null check (char_length(name) between 2 and 60),
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index work_types_nama_unik on public.work_types (village_id, lower(name));
alter table public.work_types enable row level security;
create policy pekerjaan_baca on public.work_types for select to authenticated
  using (village_id = rbr_private.my_village());
grant select on public.work_types to authenticated;

-- Isi awal = jenis pekerjaan yang sudah ada sebelumnya (tanpa "Lainnya"); Admin bisa ubah/nonaktifkan.
insert into public.work_types (village_id, name)
select v.id, x.name from public.villages v cross join (values ('Olah lahan'), ('Tanam'), ('Rawat'), ('Panen')) as x(name);

alter table public.audit_events drop constraint audit_events_object_type_check;
alter table public.audit_events add constraint audit_events_object_type_check check (object_type in
  ('profile','request','activity','obligation','compensation','report','field','rate','work_type'));

create or replace function public.rbr_save_work_type(p_id uuid, p_name text, p_active boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_id uuid := p_id; v_name text := trim(p_name);
begin
  if v_me.role <> 'admin_rt' then perform rbr_private.fail('Hanya Admin yang dapat mengatur jenis pekerjaan.'); end if;
  if char_length(coalesce(v_name,'')) < 2 or char_length(v_name) > 60 then perform rbr_private.fail('Nama pekerjaan 2–60 karakter.'); end if;
  if exists (select 1 from public.work_types where village_id = v_me.village_id and lower(name) = lower(v_name)
             and id is distinct from v_id) then
    perform rbr_private.fail('Jenis pekerjaan dengan nama ini sudah ada.');
  end if;
  if v_id is null then
    insert into public.work_types (village_id, name, created_by) values (v_me.village_id, v_name, v_me.id) returning id into v_id;
    perform rbr_private.audit('work_type', v_id, 'pekerjaan_ditambahkan', v_name);
  else
    update public.work_types set name = v_name, is_active = coalesce(p_active, is_active)
      where id = v_id and village_id = v_me.village_id;
    if not found then perform rbr_private.fail('Jenis pekerjaan tidak ditemukan.'); end if;
    perform rbr_private.audit('work_type', v_id, case when p_active then 'pekerjaan_diubah' else 'pekerjaan_dinonaktifkan' end, v_name);
  end if;
  return v_id;
end $$;

-- Permintaan: jenis pekerjaan dari daftar Admin; judul & deskripsi tidak lagi diisi warga
alter table public.requests drop constraint requests_work_type_check;
alter table public.requests add column work_type_id uuid references public.work_types(id);
alter table public.requests add constraint requests_work_type_len check (char_length(work_type) between 2 and 60);

create or replace function public.rbr_save_request(p_id uuid, p_data jsonb, p_publish boolean, p_invitees uuid[] default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles := rbr_private.me();
  v_r public.requests;
  v_id uuid := p_id;
  v_method text := coalesce(nullif(p_data->>'invite_method',''), 'invite');
  v_inv uuid; v_count int; v_len numeric; v_wid numeric; v_field uuid;
  v_wt public.work_types; v_f public.farm_fields; v_loc text; v_rtname text;
  v_agree boolean := coalesce(p_data->>'return_agree','') in ('on','true','1');
begin
  if v_me.role <> 'warga' then perform rbr_private.fail('Hanya warga yang dapat membuat permintaan bantuan.'); end if;
  select * into v_wt from public.work_types
    where id = nullif(p_data->>'work_type_id','')::uuid and village_id = v_me.village_id;
  if v_wt.id is null then perform rbr_private.fail('Pilih jenis pekerjaan.'); end if;
  if not v_wt.is_active and (p_id is null or not exists (select 1 from public.requests where id = p_id and work_type_id = v_wt.id)) then
    perform rbr_private.fail('Jenis pekerjaan ini sudah tidak tersedia. Pilih yang lain.');
  end if;
  v_len := nullif(p_data->>'land_length_m','')::numeric;
  v_wid := nullif(p_data->>'land_width_m','')::numeric;
  v_field := nullif(p_data->>'field_id','')::uuid;
  v_loc := nullif(trim(p_data->>'location'),'');
  if v_field is not null then
    select * into v_f from public.farm_fields where id = v_field and owner_id = v_me.id and is_active;
    if v_f.id is null then perform rbr_private.fail('Pilih sawah milik Anda sendiri.'); end if;
    if v_loc is null then
      select name into v_rtname from public.rt_units where id = v_f.rt_id;
      v_loc := left(concat_ws(', ', v_f.label, v_f.location_note, v_rtname), 200);
    end if;
  end if;

  if v_id is null then
    insert into public.requests (requester_id, village_id, rt_id, work_type, work_type_id, title, invite_method)
    values (v_me.id, v_me.village_id, v_me.rt_id, v_wt.name, v_wt.id, left(v_wt.name, 80), v_method)
    returning id into v_id;
    perform rbr_private.audit('request', v_id, 'dibuat_draf');
  end if;

  select * into v_r from public.requests where id = v_id for update;
  if v_r.id is null or v_r.requester_id <> v_me.id then perform rbr_private.fail('Anda bukan pemohon permintaan ini.'); end if;
  if v_r.status not in ('draft','open','invited') or exists (select 1 from public.activities where request_id = v_id) then
    perform rbr_private.fail('Permintaan sudah memiliki jadwal/peserta sehingga tidak dapat diubah dari formulir ini.');
  end if;
  if v_r.status <> 'draft' and v_method <> v_r.invite_method then
    perform rbr_private.fail('Cara mengajak tidak dapat diubah setelah permintaan diterbitkan.');
  end if;

  update public.requests set
    work_type = v_wt.name, work_type_id = v_wt.id, title = left(v_wt.name, 80), description = null,
    location = v_loc,
    field_id = v_field,
    land_length_m = v_len,
    land_width_m = v_wid,
    land_area = case when v_len is not null and v_wid is not null then round(v_len * v_wid, 2) else null end,
    land_unit = case when v_len is not null and v_wid is not null then 'm²' else null end,
    capacity = nullif(p_data->>'capacity','')::int,
    date_start = nullif(p_data->>'date_start','')::date,
    date_end = nullif(p_data->>'date_end','')::date,
    invite_method = v_method,
    return_agreement = case when v_agree then 'Bersedia membalas dengan bantuan tukar jasa (imbal balik) kepada warga yang membantu' end,
    return_terms = null,
    notes = nullif(trim(p_data->>'notes'),'')
  where id = v_id
  returning * into v_r;

  if v_method = 'invite' then
    if v_r.status = 'draft' then
      delete from public.request_invitees where request_id = v_id and not (invitee_id = any(coalesce(p_invitees,'{}')));
    end if;
    foreach v_inv in array coalesce(p_invitees, '{}') loop
      if v_inv = v_me.id then continue; end if;
      if not exists (select 1 from public.profiles where id = v_inv and village_id = v_me.village_id
                     and status = 'active' and role = 'warga') then
        perform rbr_private.fail('Ada warga terpilih yang tidak valid untuk diundang.');
      end if;
      insert into public.request_invitees (request_id, invitee_id) values (v_id, v_inv) on conflict do nothing;
    end loop;
  else
    delete from public.request_invitees where request_id = v_id and status = 'pending' and v_r.status = 'draft';
  end if;

  if p_publish and v_r.status = 'draft' then
    if v_r.location is null or v_r.land_length_m is null or v_r.land_width_m is null
       or v_r.capacity is null or v_r.date_start is null or v_r.date_end is null then
      perform rbr_private.fail('Lengkapi kolom wajib: lokasi sawah, panjang dan lebar lahan, jumlah tenaga, dan tanggal.');
    end if;
    if v_r.return_agreement is null then
      perform rbr_private.fail('Centang kesediaan melakukan bantuan balasan (imbal balik) sebelum menerbitkan.');
    end if;
    if v_r.date_start < rbr_private.today_wib() then
      perform rbr_private.fail('Tanggal mulai tidak boleh sebelum hari ini.');
    end if;
    if v_method = 'invite' then
      select count(*) into v_count from public.request_invitees where request_id = v_id;
      if v_count = 0 then perform rbr_private.fail('Pilih minimal satu warga untuk diundang.'); end if;
    end if;
    update public.requests set status = case when v_method = 'open' then 'open' else 'invited' end,
      published_at = now() where id = v_id;
    perform rbr_private.audit('request', v_id, 'diterbitkan', null, jsonb_build_object('cara', v_method));
  elsif p_id is not null then
    if v_r.status <> 'draft' and v_r.return_agreement is null then
      perform rbr_private.fail('Kesediaan bantuan balasan wajib tetap dicentang.');
    end if;
    perform rbr_private.audit('request', v_id, 'diubah');
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- 6. Konfirmasi selesai: cukup warga yang dibantu (pemohon)
-- ---------------------------------------------------------------------
create or replace function public.rbr_confirm_done(p_activity uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_a public.activities; v_r public.requests; v_p record; v_ob uuid; v_n int;
begin
  select * into v_a from public.activities where id = p_activity for update;
  select * into v_r from public.requests where id = v_a.request_id for update;
  if v_a.id is null then perform rbr_private.fail('Kegiatan tidak ditemukan.'); end if;
  if v_r.requester_id <> v_me.id then
    perform rbr_private.fail('Hanya warga yang dibantu (pemohon) yang mengonfirmasi pekerjaan sudah dilakukan.');
  end if;
  if v_a.status not in ('scheduled','in_progress','awaiting_completion_confirmation') then
    perform rbr_private.fail('Kegiatan belum dijadwalkan final atau sudah selesai.');
  end if;
  if (v_a.scheduled_at at time zone 'Asia/Jakarta')::date > rbr_private.today_wib() then
    perform rbr_private.fail('Konfirmasi pelaksanaan baru dapat diberikan pada/setelah tanggal kegiatan.');
  end if;

  update public.activities set requester_done_at = now(), status = 'completed' where id = p_activity;
  update public.requests set status = 'completed' where id = v_a.request_id;
  perform rbr_private.audit('activity', p_activity, 'pemohon_konfirmasi_terlaksana', p_note);
  perform rbr_private.audit('activity', p_activity, 'kegiatan_selesai');

  select count(*) into v_n from public.participants where activity_id = p_activity and consent = 'agreed';
  for v_p in select user_id from public.participants where activity_id = p_activity and consent = 'agreed' loop
    insert into public.obligations (activity_id, obligor_id, recipient_id, work_summary, terms, status,
                                    source_land_m2, source_participants)
    values (p_activity, v_r.requester_id, v_p.user_id, coalesce(v_r.return_agreement, 'Bantuan balasan'),
            v_r.return_terms, 'awaiting_schedule',
            case when v_r.land_m2 is not null and v_n > 0 then round(v_r.land_m2 / v_n, 2) end, v_n)
    on conflict do nothing returning id into v_ob;
    if v_ob is not null then
      perform rbr_private.audit('obligation', v_ob, 'kewajiban_tercatat', null, jsonb_build_object('asal_kegiatan', p_activity));
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 7. Laporan: tanpa eskalasi ke Kades — Admin menutup perkara sendiri
-- ---------------------------------------------------------------------
do $$
declare v_src text;
begin
  v_src := pg_get_functiondef('public.rbr_report_action(uuid,text,text,text,boolean,numeric)'::regprocedure);
  if position($q$when 'eskalasi' then v_new := 'escalated_to_village'; v_type := 'eskalasi';$q$ in v_src) = 0 then
    raise exception 'pola eskalasi tidak ditemukan';
  end if;
  v_src := replace(v_src,
    $q$when 'eskalasi' then v_new := 'escalated_to_village'; v_type := 'eskalasi';$q$,
    $q$when 'tutup' then v_new := 'closed_unresolved'; v_type := 'penutupan';$q$);
  execute v_src;
end $$;

-- Fungsi baru: hanya pengguna login (kecuali pendaftaran)
revoke all on function public.rbr_admin_warga(), public.rbr_admin_reset_password(uuid,text), public.rbr_set_avatar(text),
  public.rbr_save_work_type(uuid,text,boolean) from public, anon;
grant execute on function public.rbr_admin_warga(), public.rbr_admin_reset_password(uuid,text), public.rbr_set_avatar(text),
  public.rbr_save_work_type(uuid,text,boolean) to authenticated;
