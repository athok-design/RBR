-- =====================================================================
-- 0030: Admin punya akses penuh ke data warga (hapus PERMANEN, selalu
-- dikonfirmasi di aplikasi):
-- * hapus permintaan bantuan (beserta kegiatan, pendaftar, utang balasan
--   yang lahir darinya, laporan terkait)
-- * ubah & hapus data/akun warga
-- * ubah & hapus bidang sawah
-- * tandai lunas / hapus kewajiban, hapus laporan
-- =====================================================================

alter table public.obligations drop constraint if exists obligations_closed_via_check;
alter table public.obligations add constraint obligations_closed_via_check check (closed_via in ('pekerjaan','kompensasi','admin'));

create or replace function rbr_private.require_admin()
returns public.profiles language plpgsql stable security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me();
begin
  if v_me.id is null or v_me.role <> 'admin_rt' or v_me.status <> 'active' then perform rbr_private.fail('Hanya Admin.'); end if;
  return v_me;
end $$;

-- Hapus riwayat (dan notifikasinya, ikut terhapus otomatis)
create or replace function rbr_private.purge_audit(p_type text, p_ids uuid[])
returns void language sql security definer set search_path = '' as $$
  delete from public.audit_events where object_type = p_type and object_id = any(coalesce(p_ids, '{}'));
$$;

create or replace function rbr_private.delete_report(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform rbr_private.purge_audit('report', array[p_id]);
  delete from public.reports where id = p_id;  -- bukti, komentar, catatan Admin ikut terhapus
end $$;

create or replace function rbr_private.delete_obligation(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  for v in select id from public.reports where obligation_id = p_id loop perform rbr_private.delete_report(v); end loop;
  delete from public.applications where obligation_id = p_id;   -- kursi peserta balasan dilepas
  perform rbr_private.purge_audit('obligation', array[p_id]);
  delete from public.obligations where id = p_id;              -- tarif selisih & ganti rugi ikut terhapus
end $$;

create or replace function rbr_private.delete_request(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid; v_acts uuid[];
begin
  select array_agg(id) into v_acts from public.activities where request_id = p_id;
  for v in select id from public.obligations where activity_id = any(coalesce(v_acts, '{}')) loop perform rbr_private.delete_obligation(v); end loop;
  for v in select id from public.reports where request_id = p_id or activity_id = any(coalesce(v_acts, '{}')) loop perform rbr_private.delete_report(v); end loop;
  perform rbr_private.purge_audit('activity', v_acts);
  perform rbr_private.purge_audit('request', array[p_id]);
  delete from public.requests where id = p_id;   -- kegiatan, peserta, pendaftar ikut terhapus; utang balasan yang tertaut dilepas
end $$;

-- ---------- Hapus permintaan ----------
create or replace function public.rbr_admin_delete_request(p_request uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.require_admin(); v_r public.requests;
begin
  select * into v_r from public.requests where id = p_request;
  if v_r.id is null or v_r.village_id <> v_me.village_id then perform rbr_private.fail('Permintaan tidak ditemukan.'); end if;
  perform rbr_private.delete_request(p_request);
end $$;

-- ---------- Kewajiban ----------
create or replace function public.rbr_admin_close_obligation(p_ob uuid, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.require_admin(); v_o public.obligations; v_village uuid;
begin
  select o.* into v_o from public.obligations o where o.id = p_ob for update;
  select r.village_id into v_village from public.activities a join public.requests r on r.id = a.request_id where a.id = v_o.activity_id;
  if v_o.id is null or v_village <> v_me.village_id then perform rbr_private.fail('Kewajiban tidak ditemukan.'); end if;
  if v_o.status = 'fulfilled' then perform rbr_private.fail('Kewajiban sudah selesai.'); end if;
  perform rbr_private.unlink_return(p_ob);
  update public.obligations set status = 'fulfilled', closed_via = 'admin', fulfilled_at = now() where id = p_ob;
  perform rbr_private.audit('obligation', p_ob, 'ditutup_admin', p_note);
end $$;

create or replace function public.rbr_admin_delete_obligation(p_ob uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.require_admin(); v_village uuid;
begin
  select r.village_id into v_village from public.obligations o join public.activities a on a.id = o.activity_id
    join public.requests r on r.id = a.request_id where o.id = p_ob;
  if v_village is null or v_village <> v_me.village_id then perform rbr_private.fail('Kewajiban tidak ditemukan.'); end if;
  perform rbr_private.delete_obligation(p_ob);
end $$;

-- ---------- Laporan ----------
create or replace function public.rbr_admin_delete_report(p_report uuid)
returns text[] language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.require_admin(); v_paths text[];
begin
  if not exists (select 1 from public.reports where id = p_report and village_id = v_me.village_id) then
    perform rbr_private.fail('Laporan tidak ditemukan.');
  end if;
  select array_agg(storage_path) into v_paths from public.report_attachments where report_id = p_report;
  perform rbr_private.delete_report(p_report);
  return coalesce(v_paths, '{}');   -- aplikasi menghapus berkas bukti dari Storage
end $$;

-- ---------- Sawah ----------
create or replace function public.rbr_admin_update_field(p_id uuid, p_label text, p_area numeric, p_unit text, p_location text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.require_admin(); v_f public.farm_fields; v_owner public.profiles;
begin
  select * into v_f from public.farm_fields where id = p_id for update;
  select * into v_owner from public.profiles where id = v_f.owner_id;
  if v_f.id is null or v_owner.village_id <> v_me.village_id then perform rbr_private.fail('Data sawah tidak ditemukan.'); end if;
  if char_length(coalesce(trim(p_label),'')) < 1 then perform rbr_private.fail('Isi nama bidang sawah.'); end if;
  if p_area is null or p_area <= 0 or p_unit not in ('m²','ha') then perform rbr_private.fail('Luas tidak valid.'); end if;
  update public.farm_fields set label = left(trim(p_label), 60), area_value = p_area, area_unit = p_unit,
    location_note = nullif(left(trim(coalesce(p_location,'')), 200), '') where id = p_id;
  insert into public.farm_field_history (field_id, actor_id, action, old_data, new_data, note)
  values (p_id, v_me.id, 'dikoreksi_admin',
    jsonb_build_object('nama', v_f.label, 'luas', v_f.area_value, 'satuan', v_f.area_unit, 'lokasi', v_f.location_note),
    jsonb_build_object('nama', trim(p_label), 'luas', p_area, 'satuan', p_unit, 'lokasi', p_location),
    'Diubah Admin');
end $$;

create or replace function public.rbr_admin_delete_field(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.require_admin(); v_f public.farm_fields; v_owner public.profiles; v uuid; v_n int;
begin
  select * into v_f from public.farm_fields where id = p_id;
  select * into v_owner from public.profiles where id = v_f.owner_id;
  if v_f.id is null or v_owner.village_id <> v_me.village_id then perform rbr_private.fail('Data sawah tidak ditemukan.'); end if;
  select (select count(*) from public.requests where field_id = p_id)
       + (select count(*) from public.applications where helper_field_id = p_id and status in ('pending','accepted'))
       + (select count(*) from public.obligations where source_field_id = p_id or return_field_id = p_id) into v_n;
  if v_n > 0 then
    perform rbr_private.fail('Sawah ini masih dipakai di permintaan/kewajiban. Hapus permintaan atau kewajibannya dulu.');
  end if;
  update public.applications set helper_field_id = null where helper_field_id = p_id;
  update public.request_invitees set helper_field_id = null where helper_field_id = p_id;
  for v in select id from public.reports where field_id = p_id loop perform rbr_private.delete_report(v); end loop;
  delete from public.farm_fields where id = p_id;
end $$;

-- ---------- Warga ----------
create or replace function public.rbr_admin_update_warga(p_user uuid, p_full_name text, p_nik text, p_phone text, p_address text, p_rt uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.require_admin(); v_t public.profiles;
  v_nik text := regexp_replace(coalesce(p_nik,''), '\s', '', 'g'); v_wa text := rbr_private.norm_wa(p_phone);
begin
  select * into v_t from public.profiles where id = p_user for update;
  if v_t.id is null or v_t.role <> 'warga' or v_t.village_id <> v_me.village_id then perform rbr_private.fail('Warga tidak ditemukan.'); end if;
  if char_length(coalesce(trim(p_full_name),'')) < 2 then perform rbr_private.fail('Nama minimal 2 huruf.'); end if;
  if v_nik !~ '^[0-9]{16}$' then perform rbr_private.fail('NIK harus 16 digit angka.'); end if;
  if exists (select 1 from public.profiles where nik = v_nik and id <> p_user) then perform rbr_private.fail('NIK ini sudah dipakai warga lain.'); end if;
  if v_wa is null then perform rbr_private.fail('Nomor WhatsApp tidak valid. Contoh: 081234567890.'); end if;
  if not exists (select 1 from public.rt_units where id = p_rt and village_id = v_me.village_id) then perform rbr_private.fail('Pilih RT yang valid.'); end if;
  update public.profiles set full_name = left(trim(p_full_name), 80), nik = v_nik, phone = v_wa,
    address = nullif(left(trim(coalesce(p_address,'')), 200), ''), rt_id = p_rt
  where id = p_user;
  perform rbr_private.audit('profile', p_user, 'data_diubah_admin');
end $$;

create or replace function public.rbr_admin_delete_warga(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.require_admin(); v_t public.profiles; v uuid;
begin
  select * into v_t from public.profiles where id = p_user;
  if v_t.id is null or v_t.role <> 'warga' or v_t.village_id <> v_me.village_id then perform rbr_private.fail('Warga tidak ditemukan.'); end if;

  for v in select id from public.requests where requester_id = p_user loop perform rbr_private.delete_request(v); end loop;
  for v in select id from public.obligations where obligor_id = p_user or recipient_id = p_user loop perform rbr_private.delete_obligation(v); end loop;
  for v in select id from public.reports where reporter_id = p_user
           or field_id in (select id from public.farm_fields where owner_id = p_user) loop
    perform rbr_private.delete_report(v);
  end loop;
  delete from public.report_comments where author_id = p_user;
  delete from public.report_attachments where uploaded_by = p_user;
  delete from public.participants where user_id = p_user;
  delete from public.applications where applicant_id = p_user;
  delete from public.request_invitees where invitee_id = p_user;
  update public.applications set helper_field_id = null where helper_field_id in (select id from public.farm_fields where owner_id = p_user);
  delete from public.farm_field_history where actor_id = p_user;
  delete from public.audit_events where actor_id = p_user;
  perform rbr_private.purge_audit('profile', array[p_user]);
  delete from auth.users where id = p_user;   -- profil, sawah, notifikasi ikut terhapus
end $$;

revoke execute on function public.rbr_admin_delete_request(uuid) from public, anon;
revoke execute on function public.rbr_admin_close_obligation(uuid, text) from public, anon;
revoke execute on function public.rbr_admin_delete_obligation(uuid) from public, anon;
revoke execute on function public.rbr_admin_delete_report(uuid) from public, anon;
revoke execute on function public.rbr_admin_update_field(uuid, text, numeric, text, text) from public, anon;
revoke execute on function public.rbr_admin_delete_field(uuid) from public, anon;
revoke execute on function public.rbr_admin_update_warga(uuid, text, text, text, text, uuid) from public, anon;
revoke execute on function public.rbr_admin_delete_warga(uuid) from public, anon;
grant execute on function public.rbr_admin_delete_request(uuid) to authenticated;
grant execute on function public.rbr_admin_close_obligation(uuid, text) to authenticated;
grant execute on function public.rbr_admin_delete_obligation(uuid) to authenticated;
grant execute on function public.rbr_admin_delete_report(uuid) to authenticated;
grant execute on function public.rbr_admin_update_field(uuid, text, numeric, text, text) to authenticated;
grant execute on function public.rbr_admin_delete_field(uuid) to authenticated;
grant execute on function public.rbr_admin_update_warga(uuid, text, text, text, text, uuid) to authenticated;
grant execute on function public.rbr_admin_delete_warga(uuid) to authenticated;

-- Daftar warga untuk Admin kini menyertakan rt_id & alamat (untuk formulir ubah data)
create or replace function public.rbr_admin_warga() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me();
begin
  if v_me.role <> 'admin_rt' then perform rbr_private.fail('Hanya Admin.'); end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name, 'nik', p.nik, 'username', p.username,
             'status', p.status, 'created_at', p.created_at, 'rt_id', p.rt_id, 'rt_name', rt.label, 'rw', rt.rw, 'hamlet_name', h.name,
             'avatar_path', p.avatar_path, 'phone', p.phone, 'address', p.address)
           order by (p.status = 'pending') desc, p.full_name)
    from public.profiles p left join public.rt_units rt on rt.id = p.rt_id left join public.hamlets h on h.id = rt.hamlet_id
    where p.role = 'warga' and p.village_id = v_me.village_id and rbr_private.manages_rt(p.rt_id)), '[]'::jsonb);
end $$;
