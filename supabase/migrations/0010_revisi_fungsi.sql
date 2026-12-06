-- =====================================================================
-- Rakyat Bantu Rakyat — 0010 Revisi fungsi alur:
-- registrasi + data sawah, verifikasi sawah, tarif, terima/tolak pendaftar,
-- panjang×lebar lahan, luas lahan balasan, penyesuaian kewajiban, laporan.
-- =====================================================================

grant usage on schema rbr_private to anon;
grant execute on function rbr_private.my_role() to anon;
grant update (address) on public.profiles to authenticated;

-- ---------- Registrasi: profil + bidang sawah pertama ----------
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
  -- Peran selalu 'warga' & status 'pending'. Peran petugas hanya lewat proses administratif.
  insert into public.profiles (id, full_name, phone, address, village_id, rt_id, role, status)
  values (new.id, left(v_name, 80), left(nullif(trim(new.raw_user_meta_data->>'phone'), ''), 20),
          left(nullif(trim(new.raw_user_meta_data->>'address'), ''), 200), v_village, v_rt, 'warga', 'pending');

  -- Bidang sawah pertama (status: belum diverifikasi)
  begin
    v_frt := (new.raw_user_meta_data->>'field_rt_id')::uuid;
    v_area := (new.raw_user_meta_data->>'field_area')::numeric;
  exception when others then v_frt := null; v_area := null; end;
  v_unit := new.raw_user_meta_data->>'field_unit';
  if v_area > 0 and v_unit in ('m²','are','ha')
     and exists (select 1 from public.rt_units where id = v_frt and village_id = v_village) then
    insert into public.farm_fields (owner_id, label, rt_id, location_note, area_value, area_unit)
    values (new.id, 'Sawah 1', v_frt, left(nullif(trim(new.raw_user_meta_data->>'field_note'), ''), 200), v_area, v_unit)
    returning id into v_field;
    insert into public.farm_field_history (field_id, actor_id, action, new_data)
    values (v_field, new.id, 'dibuat_saat_registrasi',
            jsonb_build_object('luas', v_area, 'satuan', v_unit, 'rt_id', v_frt));
  end if;
  return new;
end $$;

-- ---------- Data sawah oleh warga ----------
create or replace function public.rbr_save_field(p_id uuid, p_label text, p_rt uuid, p_area numeric, p_unit text, p_location text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_old public.farm_fields; v_id uuid := p_id;
begin
  if v_me.role <> 'warga' then perform rbr_private.fail('Data sawah dikelola oleh warga pemilik.'); end if;
  if p_area is null or p_area <= 0 then perform rbr_private.fail('Luas sawah harus lebih dari 0.'); end if;
  if p_unit not in ('m²','are','ha') then perform rbr_private.fail('Pilih satuan luas: m², are, atau ha.'); end if;
  if not exists (select 1 from public.rt_units where id = p_rt and village_id = v_me.village_id) then
    perform rbr_private.fail('Pilih dusun dan RT lokasi sawah.');
  end if;
  if v_id is null then
    insert into public.farm_fields (owner_id, label, rt_id, location_note, area_value, area_unit)
    values (v_me.id, coalesce(nullif(trim(p_label),''), 'Sawah'), p_rt, nullif(trim(p_location),''), p_area, p_unit)
    returning id into v_id;
    insert into public.farm_field_history (field_id, actor_id, action, new_data)
    values (v_id, v_me.id, 'ditambahkan', jsonb_build_object('luas', p_area, 'satuan', p_unit, 'rt_id', p_rt));
    perform rbr_private.audit('field', v_id, 'sawah_ditambahkan');
  else
    select * into v_old from public.farm_fields where id = v_id for update;
    if v_old.id is null or v_old.owner_id <> v_me.id then perform rbr_private.fail('Data sawah tidak ditemukan.'); end if;
    -- Perubahan oleh warga mengembalikan status ke "belum diverifikasi"; riwayat lama tetap tersimpan
    update public.farm_fields set label = coalesce(nullif(trim(p_label),''), label), rt_id = p_rt,
      location_note = nullif(trim(p_location),''), area_value = p_area, area_unit = p_unit,
      status = 'belum_diverifikasi', status_note = null, verified_by = null, verified_at = null
    where id = v_id;
    insert into public.farm_field_history (field_id, actor_id, action, old_data, new_data)
    values (v_id, v_me.id, 'diubah_warga',
            jsonb_build_object('luas', v_old.area_value, 'satuan', v_old.area_unit, 'rt_id', v_old.rt_id, 'status', v_old.status),
            jsonb_build_object('luas', p_area, 'satuan', p_unit, 'rt_id', p_rt));
    perform rbr_private.audit('field', v_id, 'sawah_diubah');
  end if;
  return v_id;
end $$;

create or replace function public.rbr_deactivate_field(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me();
begin
  update public.farm_fields set is_active = false where id = p_id and owner_id = v_me.id and is_active;
  if not found then perform rbr_private.fail('Data sawah tidak ditemukan.'); end if;
  insert into public.farm_field_history (field_id, actor_id, action) values (p_id, v_me.id, 'dinonaktifkan_warga');
end $$;

-- ---------- Verifikasi / koreksi data sawah oleh Admin ----------
create or replace function public.rbr_verify_field(p_id uuid, p_status text, p_note text, p_area numeric default null, p_unit text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_f public.farm_fields; v_owner public.profiles;
begin
  select * into v_f from public.farm_fields where id = p_id for update;
  select * into v_owner from public.profiles where id = v_f.owner_id;
  if v_f.id is null or not (rbr_private.manages_rt(v_f.rt_id) or rbr_private.manages_rt(v_owner.rt_id)) then
    perform rbr_private.fail('Data sawah di luar wilayah Anda.');
  end if;
  if p_status not in ('belum_diverifikasi','dalam_pemeriksaan','terverifikasi') then perform rbr_private.fail('Status tidak dikenal.'); end if;
  if p_area is not null then
    if coalesce(trim(p_note),'') = '' then perform rbr_private.fail('Tuliskan alasan koreksi luas.'); end if;
    if p_area <= 0 or p_unit not in ('m²','are','ha') then perform rbr_private.fail('Luas koreksi tidak valid.'); end if;
    update public.farm_fields set area_value = p_area, area_unit = p_unit where id = p_id;
    insert into public.farm_field_history (field_id, actor_id, action, old_data, new_data, note)
    values (p_id, v_me.id, 'dikoreksi_admin',
            jsonb_build_object('luas', v_f.area_value, 'satuan', v_f.area_unit),
            jsonb_build_object('luas', p_area, 'satuan', p_unit), p_note);
  end if;
  update public.farm_fields set status = p_status, status_note = nullif(trim(p_note),''),
    verified_by = case when p_status = 'terverifikasi' then v_me.id end,
    verified_at = case when p_status = 'terverifikasi' then now() end
  where id = p_id;
  insert into public.farm_field_history (field_id, actor_id, action, old_data, new_data, note)
  values (p_id, v_me.id, 'status_' || p_status, jsonb_build_object('status', v_f.status), jsonb_build_object('status', p_status), p_note);
  perform rbr_private.audit('field', p_id, 'sawah_' || p_status, p_note);
end $$;

-- ---------- Tarif acuan penyesuaian ----------
create or replace function public.rbr_set_rate(p_amount numeric, p_unit text, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_id uuid;
begin
  if v_me.role <> 'admin_rt' then perform rbr_private.fail('Hanya Admin yang dapat mengatur tarif.'); end if;
  if p_amount is null or p_amount <= 0 then perform rbr_private.fail('Nominal tarif harus lebih dari 0.'); end if;
  if p_unit not in ('ha','are','m²') then perform rbr_private.fail('Pilih satuan tarif: per ha, per are, atau per m².'); end if;
  update public.adjustment_rates set is_active = false, deactivated_at = now()
    where village_id = v_me.village_id and is_active;
  insert into public.adjustment_rates (village_id, amount, unit, note, is_active, created_by, activated_at)
  values (v_me.village_id, round(p_amount), p_unit, nullif(trim(p_note),''), true, v_me.id, now())
  returning id into v_id;
  perform rbr_private.audit('rate', v_id, 'tarif_ditetapkan', p_note, jsonb_build_object('nominal', round(p_amount), 'satuan', p_unit));
  return v_id;
end $$;

create or replace function public.rbr_toggle_rate(p_id uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me();
begin
  if v_me.role <> 'admin_rt' then perform rbr_private.fail('Hanya Admin yang dapat mengatur tarif.'); end if;
  if not exists (select 1 from public.adjustment_rates where id = p_id and village_id = v_me.village_id) then
    perform rbr_private.fail('Tarif tidak ditemukan.');
  end if;
  if p_active then
    update public.adjustment_rates set is_active = false, deactivated_at = now()
      where village_id = v_me.village_id and is_active and id <> p_id;
    update public.adjustment_rates set is_active = true, activated_at = now(), deactivated_at = null where id = p_id;
  else
    update public.adjustment_rates set is_active = false, deactivated_at = now() where id = p_id;
  end if;
  perform rbr_private.audit('rate', p_id, case when p_active then 'tarif_diaktifkan' else 'tarif_dinonaktifkan' end);
end $$;

-- ---------- Permintaan: panjang × lebar ----------
create or replace function public.rbr_save_request(p_id uuid, p_data jsonb, p_publish boolean, p_invitees uuid[] default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles := rbr_private.me();
  v_r public.requests;
  v_id uuid := p_id;
  v_method text := coalesce(nullif(p_data->>'invite_method',''), 'invite');
  v_inv uuid; v_count int; v_len numeric; v_wid numeric; v_field uuid;
begin
  if v_me.role <> 'warga' then perform rbr_private.fail('Hanya warga yang dapat membuat permintaan bantuan.'); end if;
  v_len := nullif(p_data->>'land_length_m','')::numeric;
  v_wid := nullif(p_data->>'land_width_m','')::numeric;
  v_field := nullif(p_data->>'field_id','')::uuid;
  if v_field is not null and not exists (select 1 from public.farm_fields where id = v_field and owner_id = v_me.id) then
    perform rbr_private.fail('Pilih sawah milik Anda sendiri.');
  end if;

  if v_id is null then
    insert into public.requests (requester_id, village_id, rt_id, work_type, title, invite_method)
    values (v_me.id, v_me.village_id, v_me.rt_id, coalesce(nullif(p_data->>'work_type',''),'lainnya'),
            coalesce(nullif(trim(p_data->>'title'),''), 'Permintaan baru'), v_method)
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
    work_type = coalesce(nullif(p_data->>'work_type',''), work_type),
    title = coalesce(nullif(trim(p_data->>'title'),''), title),
    description = nullif(trim(p_data->>'description'),''),
    location = nullif(trim(p_data->>'location'),''),
    field_id = v_field,
    land_length_m = v_len,
    land_width_m = v_wid,
    -- luas otomatis dari panjang × lebar (m²)
    land_area = case when v_len is not null and v_wid is not null then round(v_len * v_wid, 2) else null end,
    land_unit = case when v_len is not null and v_wid is not null then 'm²' else null end,
    capacity = nullif(p_data->>'capacity','')::int,
    date_start = nullif(p_data->>'date_start','')::date,
    date_end = nullif(p_data->>'date_end','')::date,
    invite_method = v_method,
    return_agreement = nullif(trim(p_data->>'return_agreement'),''),
    return_terms = nullif(trim(p_data->>'return_terms'),''),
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
    if v_r.title is null or v_r.location is null or v_r.land_length_m is null or v_r.land_width_m is null
       or v_r.capacity is null or v_r.date_start is null or v_r.date_end is null or v_r.return_agreement is null then
      perform rbr_private.fail('Lengkapi kolom wajib: judul, lokasi sawah, panjang dan lebar lahan, jumlah tenaga, tanggal, dan kesepakatan balasan.');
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
    perform rbr_private.audit('request', v_id, 'diubah');
  end if;
  return v_id;
end $$;

-- ---------- Pendaftar: daftar ulang & keputusan pemohon ----------
create or replace function public.rbr_apply(p_request uuid, p_availability text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_r public.requests;
begin
  select * into v_r from public.requests where id = p_request;
  if v_r.id is null or v_r.village_id <> v_me.village_id or v_r.invite_method <> 'open' then
    perform rbr_private.fail('Permintaan tidak ditemukan.');
  end if;
  if v_me.role <> 'warga' or v_r.requester_id = v_me.id then perform rbr_private.fail('Anda tidak dapat mendaftar pada permintaan ini.'); end if;
  if v_r.status not in ('open','selection') then perform rbr_private.fail('Pendaftaran sudah ditutup.'); end if;
  insert into public.applications (request_id, applicant_id, availability, note)
  values (p_request, v_me.id, nullif(trim(p_availability),''), nullif(trim(p_note),''))
  on conflict (request_id, applicant_id) do update
    set status = 'pending', availability = excluded.availability, note = excluded.note, decided_at = null, decision_note = null;
  perform rbr_private.audit('request', p_request, 'pendaftaran_masuk', null, jsonb_build_object('warga', v_me.full_name));
end $$;

create or replace function public.rbr_decide_application(p_application uuid, p_accept boolean, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_a public.applications; v_r public.requests; v_name text;
begin
  select * into v_a from public.applications where id = p_application for update;
  select * into v_r from public.requests where id = v_a.request_id;
  if v_a.id is null or v_r.requester_id <> v_me.id then perform rbr_private.fail('Hanya pemohon yang dapat menerima/menolak pendaftar.'); end if;
  if v_a.status = 'withdrawn' then perform rbr_private.fail('Pendaftar sudah membatalkan pendaftaran.'); end if;
  if v_r.status not in ('open','selection') then perform rbr_private.fail('Permintaan tidak lagi menerima perubahan peserta.'); end if;
  if not p_accept and exists (select 1 from public.activities a join public.participants p on p.activity_id = a.id
             where a.request_id = v_r.id and p.user_id = v_a.applicant_id and a.status <> 'cancelled') then
    perform rbr_private.fail('Warga ini sudah masuk jadwal kegiatan. Ubah peserta lewat pengajuan jadwal ulang.');
  end if;
  update public.applications set status = case when p_accept then 'accepted' else 'rejected' end,
    decided_at = now(), decision_note = nullif(trim(p_note),'') where id = p_application;
  select full_name into v_name from public.profiles where id = v_a.applicant_id;
  perform rbr_private.audit('request', v_r.id, case when p_accept then 'pendaftar_diterima' else 'pendaftar_ditolak' end,
    p_note, jsonb_build_object('warga', v_name));
end $$;

create or replace function public.rbr_propose_schedule(p_request uuid, p_participants uuid[], p_scheduled_at timestamptz, p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles := rbr_private.me();
  v_r public.requests; v_a public.activities; v_u uuid; v_n int;
begin
  select * into v_r from public.requests where id = p_request for update;
  if v_r.id is null or v_r.requester_id <> v_me.id then perform rbr_private.fail('Hanya pemohon yang dapat memilih peserta dan jadwal.'); end if;
  if v_r.status not in ('open','invited','selection','scheduled') then perform rbr_private.fail('Status permintaan tidak memungkinkan pengajuan jadwal.'); end if;
  select * into v_a from public.activities where request_id = p_request for update;
  if v_a.id is not null and v_a.status not in ('awaiting_participant_consent','awaiting_rt_review','scheduled') then
    perform rbr_private.fail('Kegiatan sudah berjalan/selesai sehingga jadwal tidak dapat diubah.');
  end if;

  v_n := coalesce(array_length(p_participants, 1), 0);
  if v_n = 0 then perform rbr_private.fail('Pilih minimal satu peserta.'); end if;
  if v_n > v_r.capacity then perform rbr_private.fail(format('Peserta melebihi kebutuhan tenaga (%s orang).', v_r.capacity)); end if;
  if p_scheduled_at is null or (p_scheduled_at at time zone 'Asia/Jakarta')::date < rbr_private.today_wib() then
    perform rbr_private.fail('Jadwal tidak boleh sebelum hari ini.');
  end if;

  foreach v_u in array p_participants loop
    if not (exists (select 1 from public.request_invitees where request_id = p_request and invitee_id = v_u and status = 'accepted')
         or exists (select 1 from public.applications where request_id = p_request and applicant_id = v_u and status = 'accepted')) then
      perform rbr_private.fail('Peserta harus dari undangan yang bersedia atau pendaftar yang sudah Anda terima.');
    end if;
  end loop;

  if v_a.id is null then
    insert into public.activities (request_id, scheduled_at, schedule_note, agreement_summary, requester_confirmed_at)
    values (p_request, p_scheduled_at, nullif(trim(p_note),''),
            concat_ws(' — ', v_r.return_agreement, v_r.return_terms), now())
    returning * into v_a;
    perform rbr_private.audit('activity', v_a.id, 'jadwal_diajukan', p_note,
      jsonb_build_object('jadwal', p_scheduled_at, 'jumlah_peserta', v_n));
  else
    update public.activities set scheduled_at = p_scheduled_at, schedule_note = nullif(trim(p_note),''),
      agreement_summary = concat_ws(' — ', v_r.return_agreement, v_r.return_terms),
      version = version + 1, status = 'awaiting_participant_consent', requester_confirmed_at = now(),
      rt_reviewed_by = null, rt_reviewed_at = null
    where id = v_a.id returning * into v_a;
    delete from public.participants where activity_id = v_a.id and not (user_id = any(p_participants));
    update public.participants set consent = 'pending', consent_note = null, responded_at = null where activity_id = v_a.id;
    perform rbr_private.audit('activity', v_a.id, 'rincian_diubah', p_note,
      jsonb_build_object('jadwal', p_scheduled_at, 'versi', v_a.version, 'jumlah_peserta', v_n));
  end if;

  insert into public.participants (activity_id, user_id)
  select v_a.id, u from unnest(p_participants) u on conflict do nothing;

  update public.requests set status = 'selection' where id = p_request;
  return v_a.id;
end $$;

-- ---------- Konfirmasi kegiatan: kewajiban mencatat bagian luas per peserta ----------
create or replace function public.rbr_confirm_done(p_activity uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_a public.activities; v_r public.requests; v_p record; v_ob uuid; v_n int;
begin
  select * into v_a from public.activities where id = p_activity for update;
  select * into v_r from public.requests where id = v_a.request_id for update;
  if v_a.id is null then perform rbr_private.fail('Kegiatan tidak ditemukan.'); end if;
  if v_a.status not in ('scheduled','in_progress','awaiting_completion_confirmation') then
    perform rbr_private.fail('Kegiatan belum dijadwalkan final atau sudah selesai.');
  end if;
  if (v_a.scheduled_at at time zone 'Asia/Jakarta')::date > rbr_private.today_wib() then
    perform rbr_private.fail('Konfirmasi pelaksanaan baru dapat diberikan pada/setelah tanggal kegiatan.');
  end if;

  if v_r.requester_id = v_me.id then
    if v_a.requester_done_at is not null then perform rbr_private.fail('Anda sudah mengonfirmasi pelaksanaan.'); end if;
    update public.activities set requester_done_at = now(), status = 'awaiting_completion_confirmation'
      where id = p_activity returning * into v_a;
    perform rbr_private.audit('activity', p_activity, 'pemohon_konfirmasi_terlaksana', p_note);
  elsif rbr_private.manages_rt(v_r.rt_id) then
    if v_a.rt_done_at is not null then perform rbr_private.fail('Admin sudah mengonfirmasi pelaksanaan.'); end if;
    update public.activities set rt_done_at = now(), rt_done_by = v_me.id, status = 'awaiting_completion_confirmation'
      where id = p_activity returning * into v_a;
    perform rbr_private.audit('activity', p_activity, 'admin_rt_konfirmasi_terlaksana', p_note);
  else
    perform rbr_private.fail('Konfirmasi hanya oleh pemohon dan Admin terkait.');
  end if;

  if v_a.requester_done_at is not null and v_a.rt_done_at is not null then
    update public.activities set status = 'completed' where id = p_activity;
    update public.requests set status = 'completed' where id = v_a.request_id;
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
        perform rbr_private.audit('obligation', v_ob, 'kewajiban_tercatat', null,
          jsonb_build_object('asal_kegiatan', p_activity));
      end if;
    end loop;
  end if;
end $$;

-- ---------- Kewajiban: jadwal + panjang × lebar lahan balasan ----------
drop function if exists public.rbr_obligation_propose_schedule(uuid, timestamptz, text);
create or replace function public.rbr_obligation_propose_schedule(p_ob uuid, p_at timestamptz, p_note text,
  p_length numeric, p_width numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_o public.obligations := rbr_private.lock_obligation_as_party(p_ob);
begin
  if v_o.status not in ('awaiting_schedule','scheduled') then perform rbr_private.fail('Jadwal tidak dapat diusulkan pada status ini.'); end if;
  if p_at is null or (p_at at time zone 'Asia/Jakarta')::date < rbr_private.today_wib() then
    perform rbr_private.fail('Jadwal tidak boleh sebelum hari ini.');
  end if;
  if coalesce(p_length, 0) <= 0 or coalesce(p_width, 0) <= 0 then
    perform rbr_private.fail('Isi panjang dan lebar lahan yang akan dikerjakan (meter).');
  end if;
  update public.obligations set scheduled_at = p_at, schedule_note = nullif(trim(p_note),''),
    return_length_m = p_length, return_width_m = p_width,
    proposed_by = v_me.id, status = 'awaiting_schedule' where id = p_ob;
  perform rbr_private.audit('obligation', p_ob, case when v_o.status = 'scheduled' then 'jadwal_ulang_diajukan' else 'jadwal_diusulkan' end,
    p_note, jsonb_build_object('jadwal', p_at, 'panjang_m', p_length, 'lebar_m', p_width));
end $$;

drop function if exists public.rbr_obligation_mark_done(uuid);
create or replace function public.rbr_obligation_mark_done(p_ob uuid, p_length numeric default null, p_width numeric default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_o public.obligations := rbr_private.lock_obligation_as_party(p_ob);
begin
  if v_o.obligor_id <> v_me.id then perform rbr_private.fail('Hanya pihak yang berkewajiban yang menandai pekerjaan selesai.'); end if;
  if v_o.status not in ('scheduled','in_progress') then perform rbr_private.fail('Kewajiban belum terjadwal.'); end if;
  -- Ukuran sebenarnya di lapangan (opsional). Penerima mengonfirmasi bersama pekerjaannya.
  update public.obligations set status = 'awaiting_confirmation', done_marked_at = now(),
    return_length_m = coalesce(p_length, return_length_m), return_width_m = coalesce(p_width, return_width_m)
  where id = p_ob;
  perform rbr_private.audit('obligation', p_ob, 'ditandai_selesai', null,
    jsonb_build_object('panjang_m', coalesce(p_length, v_o.return_length_m), 'lebar_m', coalesce(p_width, v_o.return_width_m)));
end $$;

-- ---------- Perhitungan penyesuaian ----------
create or replace function rbr_private.adjustment_calc(p_ob uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_o public.obligations; v_rate public.adjustment_rates; v_village uuid; v_diff numeric; v_unit_m2 numeric;
  v_amount numeric; v_payer uuid; v_payee uuid; v_src numeric; v_ret numeric; v_obn text; v_ren text;
begin
  select o.* into v_o from public.obligations o where o.id = p_ob;
  select r.village_id into v_village from public.activities a join public.requests r on r.id = a.request_id where a.id = v_o.activity_id;
  select * into v_rate from public.adjustment_rates where village_id = v_village and is_active;
  select full_name into v_obn from public.profiles where id = v_o.obligor_id;
  select full_name into v_ren from public.profiles where id = v_o.recipient_id;
  v_src := v_o.source_land_m2; v_ret := v_o.return_land_m2;

  if v_src is null then return jsonb_build_object('siap', false, 'alasan', 'Luas lahan kegiatan pertama belum tercatat.'); end if;
  if v_ret is null then return jsonb_build_object('siap', false, 'alasan', 'Panjang dan lebar lahan balasan belum diisi.'); end if;
  if v_rate.id is null then return jsonb_build_object('siap', false, 'alasan', 'Belum ada tarif acuan aktif. Atur di menu Tarif.'); end if;

  v_diff := abs(v_src - v_ret);
  v_unit_m2 := case v_rate.unit when 'ha' then 10000 when 'are' then 100 else 1 end;
  v_amount := round(v_diff / v_unit_m2 * v_rate.amount);
  -- Pihak yang lahannya dikerjakan lebih luas membayar selisih kepada pihak lain
  if v_src > v_ret then v_payer := v_o.obligor_id; v_payee := v_o.recipient_id;
  elsif v_ret > v_src then v_payer := v_o.recipient_id; v_payee := v_o.obligor_id; end if;

  return jsonb_build_object(
    'siap', true,
    'source_land_m2', v_src, 'return_land_m2', v_ret, 'diff_m2', v_diff,
    'source_participants', v_o.source_participants,
    'rate_id', v_rate.id, 'rate_amount', v_rate.amount, 'rate_unit', v_rate.unit,
    'amount', v_amount, 'payer_id', v_payer, 'payee_id', v_payee,
    'payer_name', case when v_payer = v_o.obligor_id then v_obn when v_payer = v_o.recipient_id then v_ren end,
    'payee_name', case when v_payee = v_o.obligor_id then v_obn when v_payee = v_o.recipient_id then v_ren end,
    'basis', format('Lahan %s dikerjakan %s m² (bagian per peserta dari %s peserta); lahan %s dikerjakan %s m². Selisih %s m² × Rp%s per %s.',
      v_obn, v_src, coalesce(v_o.source_participants, 1), v_ren, v_ret, v_diff, v_rate.amount, v_rate.unit)
  );
end $$;

create or replace function public.rbr_adjustment_preview(p_ob uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not rbr_private.can_view_obligation(p_ob) then perform rbr_private.fail('Kewajiban tidak ditemukan.'); end if;
  return rbr_private.adjustment_calc(p_ob);
end $$;

create or replace function public.rbr_set_adjustment(p_ob uuid, p_note text, p_reason text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_o public.obligations; v_rt uuid; v_c jsonb; v_id uuid; v_old uuid;
begin
  select o.* into v_o from public.obligations o where o.id = p_ob for update;
  select r.rt_id into v_rt from public.activities a join public.requests r on r.id = a.request_id where a.id = v_o.activity_id;
  if v_o.id is null or not rbr_private.manages_rt(v_rt) then perform rbr_private.fail('Kewajiban di luar wilayah Anda.'); end if;
  if v_o.closed_via = 'kompensasi' then perform rbr_private.fail('Kewajiban ini ditutup dengan kompensasi; penyesuaian luas tidak diperlukan.'); end if;
  if v_o.status not in ('scheduled','in_progress','awaiting_confirmation','fulfilled') then
    perform rbr_private.fail('Penyesuaian ditetapkan setelah jadwal dan luas lahan balasan disepakati.');
  end if;
  v_c := rbr_private.adjustment_calc(p_ob);
  if not (v_c->>'siap')::boolean then perform rbr_private.fail(v_c->>'alasan'); end if;

  select id into v_old from public.obligation_adjustments where obligation_id = p_ob and is_current;
  if v_old is not null then
    if coalesce(trim(p_reason),'') = '' then perform rbr_private.fail('Penyesuaian sudah ditetapkan. Tuliskan alasan koreksi untuk menghitung ulang.'); end if;
    update public.obligation_adjustments set is_current = false where id = v_old;
  end if;

  insert into public.obligation_adjustments (obligation_id, source_land_m2, return_land_m2, diff_m2, rate_id, rate_amount, rate_unit,
    amount, payer_id, payee_id, basis, note, correction_reason, set_by)
  values (p_ob, (v_c->>'source_land_m2')::numeric, (v_c->>'return_land_m2')::numeric, (v_c->>'diff_m2')::numeric,
    (v_c->>'rate_id')::uuid, (v_c->>'rate_amount')::numeric, v_c->>'rate_unit', (v_c->>'amount')::numeric,
    nullif(v_c->>'payer_id','')::uuid, nullif(v_c->>'payee_id','')::uuid, v_c->>'basis',
    nullif(trim(p_note),''), nullif(trim(p_reason),''), v_me.id)
  returning id into v_id;
  perform rbr_private.audit('obligation', p_ob, case when v_old is null then 'penyesuaian_ditetapkan' else 'penyesuaian_dikoreksi' end,
    coalesce(nullif(trim(p_reason),''), p_note), jsonb_build_object('nominal', v_c->'amount', 'selisih_m2', v_c->'diff_m2'));
  return v_id;
end $$;

-- ---------- Laporan: kategori baru & target sawah ----------
create or replace function rbr_private.is_report_party(p_report uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.reports rp
    left join public.obligations o on o.id = rp.obligation_id
    left join public.requests rq on rq.id = rp.request_id
    left join public.farm_fields f on f.id = rp.field_id
    where rp.id = p_report and (
      rp.reporter_id = (select auth.uid())
      or (select auth.uid()) in (o.obligor_id, o.recipient_id)
      or rq.requester_id = (select auth.uid())
      or f.owner_id = (select auth.uid())
      or (rp.activity_id is not null and rbr_private.is_activity_party(rp.activity_id))
    )
  )
$$;

drop function if exists public.rbr_create_report(text, text, uuid, uuid, uuid);
create or replace function public.rbr_create_report(p_category text, p_description text,
  p_request uuid default null, p_activity uuid default null, p_obligation uuid default null, p_field uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_rq public.requests; v_id uuid; v_ok boolean := false;
  v_rt uuid; v_village uuid; v_f public.farm_fields; v_n int;
begin
  if v_me.role <> 'warga' then perform rbr_private.fail('Laporan dibuat oleh warga yang terkait.'); end if;
  if p_category not in ('luas_sawah','data_warga','sakit','menolak_kewajiban','perhitungan','lainnya') then
    perform rbr_private.fail('Jenis laporan tidak dikenal.');
  end if;
  v_n := (p_request is not null)::int + (p_activity is not null)::int + (p_obligation is not null)::int + (p_field is not null)::int;
  if v_n > 1 then perform rbr_private.fail('Pilih satu catatan yang dilaporkan.'); end if;
  if v_n = 0 and p_category not in ('data_warga','luas_sawah') then perform rbr_private.fail('Pilih kegiatan/kewajiban yang dilaporkan.'); end if;

  if p_request is not null then
    select * into v_rq from public.requests where id = p_request;
    v_ok := v_rq.requester_id = v_me.id
      or exists (select 1 from public.request_invitees where request_id = p_request and invitee_id = v_me.id)
      or exists (select 1 from public.applications where request_id = p_request and applicant_id = v_me.id);
    v_rt := v_rq.rt_id; v_village := v_rq.village_id;
  elsif p_activity is not null then
    select r.* into v_rq from public.activities a join public.requests r on r.id = a.request_id where a.id = p_activity;
    v_ok := rbr_private.is_activity_party(p_activity);
    v_rt := v_rq.rt_id; v_village := v_rq.village_id;
  elsif p_obligation is not null then
    select r.* into v_rq from public.obligations o join public.activities a on a.id = o.activity_id
      join public.requests r on r.id = a.request_id where o.id = p_obligation;
    v_ok := exists (select 1 from public.obligations where id = p_obligation and v_me.id in (obligor_id, recipient_id));
    v_rt := v_rq.rt_id; v_village := v_rq.village_id;
  elsif p_field is not null then
    select * into v_f from public.farm_fields where id = p_field;
    v_ok := v_f.id is not null and rbr_private.can_view_person_farm(v_f.owner_id);
    v_rt := v_f.rt_id; v_village := v_me.village_id;
  else
    v_ok := true; v_rt := v_me.rt_id; v_village := v_me.village_id;  -- laporan data diri / sawah sendiri
  end if;
  if not coalesce(v_ok, false) or v_rt is null then perform rbr_private.fail('Anda hanya dapat melaporkan catatan yang terkait dengan Anda.'); end if;
  if char_length(coalesce(trim(p_description),'')) < 10 then perform rbr_private.fail('Uraian minimal 10 karakter.'); end if;

  insert into public.reports (reporter_id, village_id, rt_id, request_id, activity_id, obligation_id, field_id, category, description)
  values (v_me.id, v_village, v_rt, p_request, p_activity, p_obligation, p_field, p_category, trim(p_description))
  returning id into v_id;
  if p_field is not null then
    update public.farm_fields set status = 'dalam_pemeriksaan' where id = p_field and status <> 'dalam_pemeriksaan';
    insert into public.farm_field_history (field_id, actor_id, action, note) values (p_field, v_me.id, 'dilaporkan', 'Laporan ketidaksesuaian dikirim');
  end if;
  perform rbr_private.audit('report', v_id, 'laporan_dikirim', null, jsonb_build_object('jenis', p_category));
  return v_id;
end $$;

-- Kategori "luas" berganti nama menjadi "luas_sawah" pada fungsi tindakan laporan
do $$
declare def text;
begin
  select pg_get_functiondef('public.rbr_report_action(uuid,text,text,text,boolean,numeric)'::regprocedure) into def;
  execute replace(def, 'v_rp.category = ''luas''', 'v_rp.category = ''luas_sawah''');
end $$;

-- ---------- Ringkasan dashboard (warga, Admin, Kades) ----------
create or replace function public.rbr_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_total int; v_done int;
begin
  select count(*) filter (where o.status = 'fulfilled'), count(*) into v_done, v_total
  from public.obligations o join public.activities a on a.id = o.activity_id
  join public.requests r on r.id = a.request_id where r.village_id = v_me.village_id;

  return jsonb_build_object(
    'warga_aktif', (select count(*) from public.profiles where village_id = v_me.village_id and role = 'warga' and status = 'active'),
    'kegiatan', (select count(*) from public.activities a join public.requests r on r.id = a.request_id
                 where r.village_id = v_me.village_id and a.status <> 'cancelled'),
    'kegiatan_selesai', (select count(*) from public.activities a join public.requests r on r.id = a.request_id
                 where r.village_id = v_me.village_id and a.status = 'completed'),
    'permintaan_aktif', (select count(*) from public.requests where village_id = v_me.village_id
                 and status in ('open','invited','selection','scheduled','in_progress')),
    'laporan_proses', (select count(*) from public.reports where village_id = v_me.village_id
                 and status not in ('resolved_rt','resolved_village','closed_unresolved')),
    'eskalasi', (select count(*) from public.reports where village_id = v_me.village_id
                 and status in ('escalated_to_village','mediation_village')),
    'sawah_menunggu', (select count(*) from public.farm_fields f join public.profiles p on p.id = f.owner_id
                 where p.village_id = v_me.village_id and f.is_active and f.status <> 'terverifikasi'),
    'kewajiban_saya', (select count(*) from public.obligations where v_me.id in (obligor_id, recipient_id) and status <> 'fulfilled'),
    'tingkat_penyelesaian', case when v_total = 0 then null else round(100.0 * v_done / v_total) end,
    'perlu_tindakan',
      (select count(*) from public.request_invitees i join public.requests r on r.id = i.request_id
        where i.invitee_id = v_me.id and i.status = 'pending' and r.status in ('invited','selection'))
    + (select count(*) from public.applications ap join public.requests r on r.id = ap.request_id
        where r.requester_id = v_me.id and ap.status = 'pending' and r.status in ('open','selection'))
    + (select count(*) from public.participants p join public.activities a on a.id = p.activity_id
        where p.user_id = v_me.id and p.consent = 'pending'
          and a.status = 'awaiting_participant_consent' and a.requester_confirmed_at is not null)
    + (select count(*) from public.obligations o
        where (o.status = 'awaiting_schedule' and v_me.id in (o.obligor_id, o.recipient_id)
               and (o.proposed_by is null or o.proposed_by <> v_me.id))
           or (o.status in ('awaiting_confirmation','awaiting_recipient_confirmation') and o.recipient_id = v_me.id)
           or (o.status = 'awaiting_party_consent' and v_me.id in (o.obligor_id, o.recipient_id)
               and exists (select 1 from public.compensation_agreements c where c.obligation_id = o.id
                           and c.status = 'awaiting_party_consent' and c.proposed_by <> v_me.id)))
  );
end $$;

-- ---------- Hak eksekusi ----------
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on all functions in schema rbr_private from public;
grant execute on all functions in schema rbr_private to authenticated;
grant execute on function rbr_private.my_role() to anon;
grant execute on function rbr_private.to_m2(numeric, text) to anon;
revoke execute on function rbr_private.handle_new_user() from authenticated, anon;
grant execute on function rbr_private.handle_new_user() to supabase_auth_admin;
