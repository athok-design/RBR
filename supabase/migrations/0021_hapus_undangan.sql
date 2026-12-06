-- =====================================================================
-- 0021: Hapus alur undangan. Permintaan selalu "terbuka":
-- warga satu desa mendaftar, pemohon memilih peserta dari pendaftar.
-- Tabel request_invitees dibiarkan (kosong) agar riwayat lama tetap aman.
-- =====================================================================

update public.requests set invite_method = 'open' where invite_method <> 'open';
update public.requests set status = 'open' where status = 'invited';
alter table public.requests alter column invite_method set default 'open';
alter table public.requests drop constraint if exists requests_invite_method_check;
alter table public.requests add constraint requests_invite_method_check check (invite_method = 'open');

drop function if exists public.rbr_respond_invite(uuid, boolean, text, uuid, date);
drop function if exists public.rbr_save_request(uuid, jsonb, boolean, uuid[]);

create or replace function public.rbr_save_request(p_id uuid, p_data jsonb, p_publish boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles := rbr_private.me();
  v_r public.requests;
  v_id uuid := p_id;
  v_field uuid;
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
  v_field := nullif(p_data->>'field_id','')::uuid;
  v_loc := nullif(trim(p_data->>'location'),'');
  if v_field is not null then
    select * into v_f from public.farm_fields where id = v_field and owner_id = v_me.id and is_active;
    if v_f.id is null then perform rbr_private.fail('Pilih sawah milik Anda sendiri.'); end if;
    if v_loc is null then
      select label into v_rtname from public.rt_units where id = v_f.rt_id;
      v_loc := left(concat_ws(', ', v_f.label, v_f.location_note, v_rtname), 200);
    end if;
  end if;

  if v_id is null then
    insert into public.requests (requester_id, village_id, rt_id, work_type, work_type_id, title, invite_method)
    values (v_me.id, v_me.village_id, v_me.rt_id, v_wt.name, v_wt.id, left(v_wt.name, 80), 'open')
    returning id into v_id;
    perform rbr_private.audit('request', v_id, 'dibuat_draf');
  end if;

  select * into v_r from public.requests where id = v_id for update;
  if v_r.id is null or v_r.requester_id <> v_me.id then perform rbr_private.fail('Anda bukan pemohon permintaan ini.'); end if;
  if v_r.status not in ('draft','open') or exists (select 1 from public.activities where request_id = v_id) then
    perform rbr_private.fail('Permintaan sudah memiliki jadwal/peserta sehingga tidak dapat diubah dari formulir ini.');
  end if;

  update public.requests set
    work_type = v_wt.name, work_type_id = v_wt.id, title = left(v_wt.name, 80), description = null,
    location = v_loc,
    field_id = v_field,
    land_length_m = null, land_width_m = null, land_area = null, land_unit = null,
    capacity = nullif(p_data->>'capacity','')::int,
    date_start = nullif(p_data->>'date_start','')::date,
    date_end = nullif(p_data->>'date_end','')::date,
    invite_method = 'open',
    return_agreement = case when v_agree then 'Bersedia membalas dengan bantuan tukar jasa (imbal balik) kepada warga yang membantu' end,
    return_terms = null,
    notes = nullif(trim(p_data->>'notes'),'')
  where id = v_id
  returning * into v_r;

  if p_publish and v_r.status = 'draft' then
    if v_r.field_id is null then perform rbr_private.fail('Pilih bidang sawah Anda yang akan dikerjakan.'); end if;
    if v_r.location is null or v_r.capacity is null or v_r.date_start is null or v_r.date_end is null then
      perform rbr_private.fail('Lengkapi kolom wajib: bidang sawah, jumlah tenaga, dan tanggal.');
    end if;
    if v_r.return_agreement is null then
      perform rbr_private.fail('Centang kesediaan melakukan bantuan balasan (imbal balik) sebelum menerbitkan.');
    end if;
    if v_r.date_start < rbr_private.today_wib() then
      perform rbr_private.fail('Tanggal mulai tidak boleh sebelum hari ini.');
    end if;
    update public.requests set status = 'open', published_at = now() where id = v_id;
    perform rbr_private.audit('request', v_id, 'diterbitkan', null, jsonb_build_object('cara', 'open'));
  elsif p_id is not null then
    if v_r.status <> 'draft' and v_r.return_agreement is null then
      perform rbr_private.fail('Kesediaan bantuan balasan wajib tetap dicentang.');
    end if;
    perform rbr_private.audit('request', v_id, 'diubah');
  end if;
  return v_id;
end $$;

revoke execute on function public.rbr_save_request(uuid, jsonb, boolean) from public, anon;
grant execute on function public.rbr_save_request(uuid, jsonb, boolean) to authenticated;
