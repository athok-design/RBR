-- =====================================================================
-- Rakyat Bantu Rakyat — 0003 Fungsi alur (RPC) & transisi status
-- Semua perubahan status divalidasi di sini (server-side, satu transaksi)
-- dan dicatat ke audit_events. Pesan error berbahasa Indonesia.
-- =====================================================================

-- ---------- Bantu umum ----------
create or replace function rbr_private.fail(p_msg text) returns void
language plpgsql as $$ begin raise exception using message = p_msg, errcode = 'P0001'; end $$;

create or replace function rbr_private.me() returns public.profiles
language plpgsql stable security definer set search_path = '' as $$
declare v public.profiles;
begin
  select * into v from public.profiles where id = (select auth.uid());
  if v.id is null then perform rbr_private.fail('Sesi tidak valid. Silakan masuk kembali.'); end if;
  if v.status <> 'active' then perform rbr_private.fail('Akun belum aktif. Hubungi Admin RT untuk verifikasi.'); end if;
  return v;
end $$;

create or replace function rbr_private.audit(p_type text, p_id uuid, p_action text, p_note text default null, p_meta jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_events (actor_id, object_type, object_id, action, note, metadata)
  values ((select auth.uid()), p_type, p_id, p_action, p_note, coalesce(p_meta, '{}'::jsonb))
$$;

create or replace function rbr_private.today_wib() returns date
language sql stable as $$ select (now() at time zone 'Asia/Jakarta')::date $$;

-- ---------- Registrasi: buat profil otomatis ----------
create or replace function rbr_private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_rt uuid; v_village uuid; v_name text;
begin
  v_name := nullif(trim(new.raw_user_meta_data->>'full_name'), '');
  begin v_rt := (new.raw_user_meta_data->>'rt_id')::uuid; exception when others then v_rt := null; end;
  select village_id into v_village from public.rt_units where id = v_rt;
  if v_name is null or v_village is null then
    raise exception using message = 'Nama dan RT wajib diisi saat registrasi.';
  end if;
  -- Peran selalu 'warga' & status 'pending'. Peran petugas hanya lewat proses administratif.
  insert into public.profiles (id, full_name, phone, village_id, rt_id, role, status)
  values (new.id, left(v_name, 80), left(nullif(trim(new.raw_user_meta_data->>'phone'), ''), 20),
          v_village, v_rt, 'warga', 'pending');
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function rbr_private.handle_new_user();

-- ---------- Profil ----------
create or replace function public.rbr_my_profile() returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(p) || jsonb_build_object('rt_name', rt.name, 'village_name', v.name)
  from public.profiles p
  join public.villages v on v.id = p.village_id
  left join public.rt_units rt on rt.id = p.rt_id
  where p.id = (select auth.uid())
$$;

-- Kontak hanya untuk diri sendiri, petugas RT terkait, atau pihak dalam kegiatan/kewajiban yang sama
create or replace function public.rbr_get_contact(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); ok boolean;
begin
  ok := p_user = me
    or exists (select 1 from public.profiles t where t.id = p_user
               and rbr_private.my_role() = 'admin_rt' and t.rt_id = rbr_private.my_rt())
    or exists (select 1 from public.activities a join public.requests r on r.id = a.request_id
               join public.participants p1 on p1.activity_id = a.id
               where a.status <> 'cancelled' and p1.consent <> 'rejected'
                 and ((r.requester_id = me and p1.user_id = p_user) or (r.requester_id = p_user and p1.user_id = me)))
    or exists (select 1 from public.obligations o
               where (o.obligor_id = me and o.recipient_id = p_user) or (o.obligor_id = p_user and o.recipient_id = me));
  if not ok then return null; end if;
  return (select jsonb_build_object('phone', phone, 'address_note', address_note) from public.profiles where id = p_user);
end $$;

-- Admin RT memverifikasi / menonaktifkan warga di RT-nya
create or replace function public.rbr_set_warga_status(p_user uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_t public.profiles;
begin
  if v_me.role <> 'admin_rt' then perform rbr_private.fail('Hanya Admin RT yang dapat mengubah status warga.'); end if;
  if p_status not in ('active','inactive') then perform rbr_private.fail('Status tidak dikenal.'); end if;
  select * into v_t from public.profiles where id = p_user;
  if v_t.id is null or v_t.rt_id is distinct from v_me.rt_id or v_t.role <> 'warga' then
    perform rbr_private.fail('Warga tidak ditemukan di RT Anda.');
  end if;
  update public.profiles set status = p_status where id = p_user;
  perform rbr_private.audit('profile', p_user, 'status_' || p_status, null, jsonb_build_object('sebelumnya', v_t.status));
end $$;

-- =====================================================================
-- PERMINTAAN
-- =====================================================================
create or replace function public.rbr_save_request(p_id uuid, p_data jsonb, p_publish boolean, p_invitees uuid[] default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles := rbr_private.me();
  v_r public.requests;
  v_id uuid := p_id;
  v_method text := coalesce(nullif(p_data->>'invite_method',''), 'invite');
  v_inv uuid;
  v_count int;
begin
  if v_me.role <> 'warga' then perform rbr_private.fail('Hanya warga yang dapat membuat permintaan bantuan.'); end if;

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
    land_area = nullif(p_data->>'land_area','')::numeric,
    land_unit = nullif(trim(p_data->>'land_unit'),''),
    capacity = nullif(p_data->>'capacity','')::int,
    date_start = nullif(p_data->>'date_start','')::date,
    date_end = nullif(p_data->>'date_end','')::date,
    invite_method = v_method,
    return_agreement = nullif(trim(p_data->>'return_agreement'),''),
    return_terms = nullif(trim(p_data->>'return_terms'),''),
    notes = nullif(trim(p_data->>'notes'),'')
  where id = v_id
  returning * into v_r;

  -- Daftar undangan (hanya warga aktif satu desa, bukan diri sendiri)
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
    if v_r.title is null or v_r.location is null or v_r.land_area is null or v_r.land_unit is null
       or v_r.capacity is null or v_r.date_start is null or v_r.date_end is null or v_r.return_agreement is null then
      perform rbr_private.fail('Lengkapi kolom wajib: judul, lokasi, luas dan satuan, kapasitas, rentang tanggal, dan kesepakatan balasan.');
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

create or replace function public.rbr_delete_draft(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me();
begin
  delete from public.requests where id = p_request and requester_id = v_me.id and status = 'draft';
  if not found then perform rbr_private.fail('Draf tidak ditemukan atau sudah diterbitkan.'); end if;
  delete from public.audit_events where object_type = 'request' and object_id = p_request;
end $$;

create or replace function public.rbr_cancel_request(p_request uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_r public.requests;
begin
  select * into v_r from public.requests where id = p_request for update;
  if v_r.id is null or v_r.requester_id <> v_me.id then perform rbr_private.fail('Permintaan tidak ditemukan.'); end if;
  if v_r.status in ('completed','cancelled','draft') then perform rbr_private.fail('Permintaan ini tidak dapat dibatalkan.'); end if;
  if exists (select 1 from public.activities where request_id = p_request
             and status in ('awaiting_completion_confirmation','completed')) then
    perform rbr_private.fail('Kegiatan sudah dikonfirmasi terlaksana sehingga tidak dapat dibatalkan.');
  end if;
  if coalesce(trim(p_reason),'') = '' then perform rbr_private.fail('Tuliskan alasan pembatalan.'); end if;
  update public.requests set status = 'cancelled', cancel_reason = p_reason where id = p_request;
  update public.activities set status = 'cancelled', cancel_reason = p_reason where request_id = p_request;
  update public.request_invitees set status = 'expired' where request_id = p_request and status = 'pending';
  perform rbr_private.audit('request', p_request, 'dibatalkan', p_reason);
end $$;

-- ---------- Respons undangan & pendaftaran ----------
create or replace function public.rbr_respond_invite(p_request uuid, p_accept boolean, p_availability text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_r public.requests;
begin
  select * into v_r from public.requests where id = p_request;
  if not exists (select 1 from public.request_invitees where request_id = p_request and invitee_id = v_me.id) then
    perform rbr_private.fail('Anda tidak diundang pada permintaan ini.');
  end if;
  if v_r.status not in ('invited','selection') then perform rbr_private.fail('Permintaan ini tidak lagi menerima respons.'); end if;
  if exists (select 1 from public.activities a join public.participants p on p.activity_id = a.id
             where a.request_id = p_request and p.user_id = v_me.id and a.status <> 'cancelled') then
    perform rbr_private.fail('Anda sudah terpilih sebagai peserta. Gunakan halaman kegiatan untuk menyetujui/menolak rincian.');
  end if;
  update public.request_invitees set status = case when p_accept then 'accepted' else 'declined' end,
    availability = nullif(trim(p_availability),''), responded_at = now()
  where request_id = p_request and invitee_id = v_me.id;
  perform rbr_private.audit('request', p_request, case when p_accept then 'undangan_diterima' else 'undangan_ditolak' end,
    null, jsonb_build_object('warga', v_me.full_name));
end $$;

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
    set status = 'pending', availability = excluded.availability, note = excluded.note;
  perform rbr_private.audit('request', p_request, 'pendaftaran_masuk', null, jsonb_build_object('warga', v_me.full_name));
end $$;

create or replace function public.rbr_withdraw_application(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me();
begin
  if exists (select 1 from public.activities a join public.participants p on p.activity_id = a.id
             where a.request_id = p_request and p.user_id = v_me.id and a.status <> 'cancelled') then
    perform rbr_private.fail('Anda sudah terpilih sebagai peserta. Tolak rincian di halaman kegiatan bila berhalangan.');
  end if;
  update public.applications set status = 'withdrawn' where request_id = p_request and applicant_id = v_me.id;
  if not found then perform rbr_private.fail('Pendaftaran tidak ditemukan.'); end if;
  perform rbr_private.audit('request', p_request, 'pendaftaran_dibatalkan', null, jsonb_build_object('warga', v_me.full_name));
end $$;

-- =====================================================================
-- PEMILIHAN PESERTA, JADWAL, & KEGIATAN
-- =====================================================================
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
  if v_n > v_r.capacity then perform rbr_private.fail(format('Peserta melebihi kapasitas (%s orang).', v_r.capacity)); end if;
  if p_scheduled_at is null or (p_scheduled_at at time zone 'Asia/Jakarta')::date < rbr_private.today_wib() then
    perform rbr_private.fail('Jadwal tidak boleh sebelum hari ini.');
  end if;

  foreach v_u in array p_participants loop
    if not (exists (select 1 from public.request_invitees where request_id = p_request and invitee_id = v_u and status = 'accepted')
         or exists (select 1 from public.applications where request_id = p_request and applicant_id = v_u and status = 'pending')) then
      perform rbr_private.fail('Peserta harus dipilih dari warga yang menerima undangan atau mendaftar.');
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
    -- Perubahan rincian: semua peserta wajib menyetujui ulang
    update public.participants set consent = 'pending', consent_note = null, responded_at = null where activity_id = v_a.id;
    perform rbr_private.audit('activity', v_a.id, 'rincian_diubah', p_note,
      jsonb_build_object('jadwal', p_scheduled_at, 'versi', v_a.version, 'jumlah_peserta', v_n));
  end if;

  insert into public.participants (activity_id, user_id)
  select v_a.id, u from unnest(p_participants) u on conflict do nothing;

  update public.requests set status = 'selection' where id = p_request;
  return v_a.id;
end $$;

create or replace function public.rbr_participant_consent(p_activity uuid, p_agree boolean, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_a public.activities;
begin
  select * into v_a from public.activities where id = p_activity for update;
  if not exists (select 1 from public.participants where activity_id = p_activity and user_id = v_me.id) then
    perform rbr_private.fail('Anda bukan peserta kegiatan ini.');
  end if;
  if v_a.status <> 'awaiting_participant_consent' or v_a.requester_confirmed_at is null then
    perform rbr_private.fail('Rincian kegiatan sedang tidak menunggu persetujuan peserta.');
  end if;
  if not p_agree and coalesce(trim(p_note),'') = '' then
    perform rbr_private.fail('Tuliskan alasan singkat agar pemohon dapat menyesuaikan.');
  end if;
  update public.participants set consent = case when p_agree then 'agreed' else 'rejected' end,
    consent_note = nullif(trim(p_note),''), responded_at = now()
  where activity_id = p_activity and user_id = v_me.id;
  perform rbr_private.audit('activity', p_activity, case when p_agree then 'peserta_setuju' else 'peserta_menolak' end,
    p_note, jsonb_build_object('warga', v_me.full_name, 'versi', v_a.version));

  if not exists (select 1 from public.participants where activity_id = p_activity and consent <> 'agreed') then
    update public.activities set status = 'awaiting_rt_review' where id = p_activity;
    perform rbr_private.audit('activity', p_activity, 'menunggu_admin_rt');
  end if;
end $$;

create or replace function public.rbr_rt_review(p_activity uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_a public.activities; v_r public.requests;
begin
  select * into v_a from public.activities where id = p_activity for update;
  select * into v_r from public.requests where id = v_a.request_id;
  if v_a.id is null or v_me.role <> 'admin_rt' or v_r.rt_id is distinct from v_me.rt_id then perform rbr_private.fail('Kegiatan ini di luar wilayah RT Anda.'); end if;
  if v_a.status <> 'awaiting_rt_review' then perform rbr_private.fail('Kegiatan tidak sedang menunggu pemeriksaan Admin RT.'); end if;
  if p_approve then
    update public.activities set status = 'scheduled', rt_reviewed_by = v_me.id, rt_reviewed_at = now(),
      rt_review_note = nullif(trim(p_note),'') where id = p_activity;
    update public.requests set status = 'scheduled' where id = v_a.request_id;
    perform rbr_private.audit('activity', p_activity, 'disetujui_admin_rt', p_note);
  else
    if coalesce(trim(p_note),'') = '' then perform rbr_private.fail('Tuliskan bagian yang perlu diperbaiki.'); end if;
    update public.activities set status = 'awaiting_participant_consent', requester_confirmed_at = null,
      rt_reviewed_by = v_me.id, rt_reviewed_at = now(), rt_review_note = p_note where id = p_activity;
    update public.participants set consent = 'pending', responded_at = null where activity_id = p_activity;
    perform rbr_private.audit('activity', p_activity, 'perlu_perbaikan', p_note);
  end if;
end $$;

-- Konfirmasi pelaksanaan oleh pemohon dan Admin RT (urutan bebas).
-- Setelah keduanya tercatat: kegiatan selesai & kewajiban balasan dibentuk.
create or replace function public.rbr_confirm_done(p_activity uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_a public.activities; v_r public.requests; v_p record; v_ob uuid;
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
  elsif v_me.role = 'admin_rt' and v_r.rt_id = v_me.rt_id then
    if v_a.rt_done_at is not null then perform rbr_private.fail('Admin RT sudah mengonfirmasi pelaksanaan.'); end if;
    update public.activities set rt_done_at = now(), rt_done_by = v_me.id, status = 'awaiting_completion_confirmation'
      where id = p_activity returning * into v_a;
    perform rbr_private.audit('activity', p_activity, 'admin_rt_konfirmasi_terlaksana', p_note);
  else
    perform rbr_private.fail('Konfirmasi hanya oleh pemohon dan Admin RT terkait.');
  end if;

  if v_a.requester_done_at is not null and v_a.rt_done_at is not null then
    update public.activities set status = 'completed' where id = p_activity;
    update public.requests set status = 'completed' where id = v_a.request_id;
    perform rbr_private.audit('activity', p_activity, 'kegiatan_selesai');
    for v_p in select user_id from public.participants where activity_id = p_activity and consent = 'agreed' loop
      insert into public.obligations (activity_id, obligor_id, recipient_id, work_summary, terms, status)
      values (p_activity, v_r.requester_id, v_p.user_id, coalesce(v_r.return_agreement, 'Bantuan balasan'),
              v_r.return_terms, 'awaiting_schedule')
      on conflict do nothing returning id into v_ob;
      if v_ob is not null then
        perform rbr_private.audit('obligation', v_ob, 'kewajiban_tercatat', null,
          jsonb_build_object('asal_kegiatan', p_activity));
      end if;
    end loop;
  end if;
end $$;

-- =====================================================================
-- KEWAJIBAN BALASAN & KOMPENSASI
-- =====================================================================
create or replace function rbr_private.lock_obligation_as_party(p_ob uuid) returns public.obligations
language plpgsql security definer set search_path = '' as $$
declare v_o public.obligations;
begin
  select * into v_o from public.obligations where id = p_ob for update;
  if v_o.id is null or (select auth.uid()) not in (v_o.obligor_id, v_o.recipient_id) then
    perform rbr_private.fail('Anda bukan pihak dalam kewajiban ini.');
  end if;
  return v_o;
end $$;

create or replace function public.rbr_obligation_propose_schedule(p_ob uuid, p_at timestamptz, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_o public.obligations := rbr_private.lock_obligation_as_party(p_ob);
begin
  if v_o.status not in ('awaiting_schedule','scheduled') then perform rbr_private.fail('Jadwal tidak dapat diusulkan pada status ini.'); end if;
  if p_at is null or (p_at at time zone 'Asia/Jakarta')::date < rbr_private.today_wib() then
    perform rbr_private.fail('Jadwal tidak boleh sebelum hari ini.');
  end if;
  update public.obligations set scheduled_at = p_at, schedule_note = nullif(trim(p_note),''),
    proposed_by = v_me.id, status = 'awaiting_schedule' where id = p_ob;
  perform rbr_private.audit('obligation', p_ob, case when v_o.status = 'scheduled' then 'jadwal_ulang_diajukan' else 'jadwal_diusulkan' end,
    p_note, jsonb_build_object('jadwal', p_at));
end $$;

create or replace function public.rbr_obligation_accept_schedule(p_ob uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_o public.obligations := rbr_private.lock_obligation_as_party(p_ob);
begin
  if v_o.status <> 'awaiting_schedule' or v_o.scheduled_at is null or v_o.proposed_by is null then
    perform rbr_private.fail('Belum ada usulan jadwal untuk disetujui.');
  end if;
  if v_o.proposed_by = v_me.id then perform rbr_private.fail('Usulan Anda menunggu persetujuan pihak lain.'); end if;
  update public.obligations set status = 'scheduled', proposed_by = null where id = p_ob;
  perform rbr_private.audit('obligation', p_ob, 'jadwal_disepakati', null, jsonb_build_object('jadwal', v_o.scheduled_at));
end $$;

create or replace function public.rbr_obligation_mark_done(p_ob uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_o public.obligations := rbr_private.lock_obligation_as_party(p_ob);
begin
  if v_o.obligor_id <> v_me.id then perform rbr_private.fail('Hanya pihak yang berkewajiban yang menandai pekerjaan selesai.'); end if;
  if v_o.status not in ('scheduled','in_progress') then perform rbr_private.fail('Kewajiban belum terjadwal.'); end if;
  update public.obligations set status = 'awaiting_confirmation', done_marked_at = now() where id = p_ob;
  perform rbr_private.audit('obligation', p_ob, 'ditandai_selesai');
end $$;

create or replace function public.rbr_obligation_confirm_done(p_ob uuid, p_ok boolean, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_o public.obligations := rbr_private.lock_obligation_as_party(p_ob);
begin
  if v_o.recipient_id <> v_me.id then perform rbr_private.fail('Hanya penerima bantuan balasan yang dapat mengonfirmasi.'); end if;
  if v_o.status <> 'awaiting_confirmation' then perform rbr_private.fail('Kewajiban tidak sedang menunggu konfirmasi.'); end if;
  if p_ok then
    update public.obligations set status = 'fulfilled', closed_via = 'pekerjaan', fulfilled_at = now() where id = p_ob;
    perform rbr_private.audit('obligation', p_ob, 'kewajiban_terpenuhi', p_note);
  else
    if coalesce(trim(p_note),'') = '' then perform rbr_private.fail('Tuliskan apa yang belum sesuai.'); end if;
    update public.obligations set status = 'scheduled', done_marked_at = null where id = p_ob;
    perform rbr_private.audit('obligation', p_ob, 'konfirmasi_ditolak', p_note);
  end if;
end $$;

create or replace function public.rbr_compensation_propose(p_ob uuid, p_amount numeric, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_o public.obligations := rbr_private.lock_obligation_as_party(p_ob); v_id uuid;
begin
  if v_o.status not in ('awaiting_schedule','scheduled') then perform rbr_private.fail('Kompensasi tidak dapat diusulkan pada status ini.'); end if;
  if p_amount is null or p_amount <= 0 then perform rbr_private.fail('Nominal harus lebih dari 0.'); end if;
  insert into public.compensation_agreements (obligation_id, amount, note, proposed_by, obligor_agreed_at, recipient_agreed_at)
  values (p_ob, round(p_amount), nullif(trim(p_note),''), v_me.id,
          case when v_me.id = v_o.obligor_id then now() end,
          case when v_me.id = v_o.recipient_id then now() end)
  returning id into v_id;
  update public.obligations set status = 'awaiting_party_consent' where id = p_ob;
  perform rbr_private.audit('obligation', p_ob, 'kompensasi_diusulkan', p_note, jsonb_build_object('nominal', round(p_amount)));
  return v_id;
end $$;

create or replace function public.rbr_compensation_respond(p_comp uuid, p_agree boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_c public.compensation_agreements; v_o public.obligations;
begin
  select * into v_c from public.compensation_agreements where id = p_comp for update;
  v_o := rbr_private.lock_obligation_as_party(v_c.obligation_id);
  if v_c.status <> 'awaiting_party_consent' then perform rbr_private.fail('Usulan kompensasi sudah diproses.'); end if;
  if v_c.proposed_by = v_me.id then perform rbr_private.fail('Usulan Anda menunggu persetujuan pihak lain.'); end if;
  if p_agree then
    update public.compensation_agreements set status = 'awaiting_recipient_confirmation',
      obligor_agreed_at = coalesce(obligor_agreed_at, now()), recipient_agreed_at = coalesce(recipient_agreed_at, now())
    where id = p_comp;
    update public.obligations set status = 'awaiting_recipient_confirmation' where id = v_o.id;
    perform rbr_private.audit('obligation', v_o.id, 'kompensasi_disepakati', null, jsonb_build_object('nominal', v_c.amount));
  else
    update public.compensation_agreements set status = 'rejected' where id = p_comp;
    update public.obligations set status = 'awaiting_schedule' where id = v_o.id;
    perform rbr_private.audit('obligation', v_o.id, 'kompensasi_ditolak');
  end if;
end $$;

create or replace function public.rbr_compensation_confirm_received(p_comp uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_c public.compensation_agreements; v_o public.obligations;
begin
  select * into v_c from public.compensation_agreements where id = p_comp for update;
  v_o := rbr_private.lock_obligation_as_party(v_c.obligation_id);
  if v_o.recipient_id <> v_me.id then perform rbr_private.fail('Hanya penerima yang dapat mengonfirmasi penerimaan.'); end if;
  if v_c.status <> 'awaiting_recipient_confirmation' then perform rbr_private.fail('Kompensasi belum disepakati kedua pihak.'); end if;
  update public.compensation_agreements set status = 'received', received_confirmed_at = now() where id = p_comp;
  update public.obligations set status = 'fulfilled', closed_via = 'kompensasi', fulfilled_at = now() where id = v_o.id;
  perform rbr_private.audit('obligation', v_o.id, 'kompensasi_diterima', null, jsonb_build_object('nominal', v_c.amount));
end $$;

-- =====================================================================
-- LAPORAN, TANGGAPAN, MEDIASI
-- =====================================================================
create or replace function public.rbr_create_report(p_category text, p_description text,
  p_request uuid default null, p_activity uuid default null, p_obligation uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_rq public.requests; v_id uuid; v_ok boolean := false;
begin
  if v_me.role <> 'warga' then perform rbr_private.fail('Laporan dibuat oleh warga yang terkait.'); end if;
  if (p_request is not null)::int + (p_activity is not null)::int + (p_obligation is not null)::int <> 1 then
    perform rbr_private.fail('Pilih satu catatan yang dilaporkan.');
  end if;
  if p_request is not null then
    select * into v_rq from public.requests where id = p_request;
    v_ok := v_rq.requester_id = v_me.id
      or exists (select 1 from public.request_invitees where request_id = p_request and invitee_id = v_me.id)
      or exists (select 1 from public.applications where request_id = p_request and applicant_id = v_me.id);
  elsif p_activity is not null then
    select r.* into v_rq from public.activities a join public.requests r on r.id = a.request_id where a.id = p_activity;
    v_ok := rbr_private.is_activity_party(p_activity);
  else
    select r.* into v_rq from public.obligations o join public.activities a on a.id = o.activity_id
      join public.requests r on r.id = a.request_id where o.id = p_obligation;
    v_ok := exists (select 1 from public.obligations where id = p_obligation and v_me.id in (obligor_id, recipient_id));
  end if;
  if not coalesce(v_ok, false) or v_rq.id is null then perform rbr_private.fail('Anda hanya dapat melaporkan catatan yang terkait dengan Anda.'); end if;
  if p_category not in ('luas','sakit','menolak_kewajiban','lainnya') then perform rbr_private.fail('Jenis laporan tidak dikenal.'); end if;
  if char_length(coalesce(trim(p_description),'')) < 10 then perform rbr_private.fail('Uraian minimal 10 karakter.'); end if;

  insert into public.reports (reporter_id, village_id, rt_id, request_id, activity_id, obligation_id, category, description)
  values (v_me.id, v_rq.village_id, v_rq.rt_id, p_request, p_activity, p_obligation, p_category, trim(p_description))
  returning id into v_id;
  perform rbr_private.audit('report', v_id, 'laporan_dikirim', null, jsonb_build_object('jenis', p_category));
  return v_id;
end $$;

create or replace function public.rbr_add_attachment(p_report uuid, p_path text, p_mime text, p_size int) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me();
begin
  if not (exists (select 1 from public.reports where id = p_report and reporter_id = v_me.id) or rbr_private.is_report_officer(p_report)) then
    perform rbr_private.fail('Anda tidak dapat menambah bukti pada laporan ini.');
  end if;
  if split_part(p_path, '/', 1) <> p_report::text then perform rbr_private.fail('Lokasi berkas tidak valid.'); end if;
  if p_mime not in ('image/jpeg','image/png','image/webp','application/pdf') then perform rbr_private.fail('Tipe berkas tidak diterima.'); end if;
  insert into public.report_attachments (report_id, storage_path, mime_type, size_bytes, uploaded_by)
  values (p_report, p_path, p_mime, p_size, v_me.id);
  perform rbr_private.audit('report', p_report, 'bukti_ditambahkan');
end $$;

create or replace function public.rbr_report_comment(p_report uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_status text;
begin
  if not rbr_private.is_report_party(p_report) then perform rbr_private.fail('Hanya pihak terkait yang dapat menanggapi.'); end if;
  select status into v_status from public.reports where id = p_report;
  if v_status in ('resolved_rt','resolved_village','closed_unresolved') then perform rbr_private.fail('Laporan sudah ditutup.'); end if;
  insert into public.report_comments (report_id, author_id, body) values (p_report, v_me.id, trim(p_body));
  perform rbr_private.audit('report', p_report, 'tanggapan_pihak', null, jsonb_build_object('warga', v_me.full_name));
end $$;

-- Tindakan petugas. Admin RT: tingkat RT. Kepala Desa: perkara yang dieskalasi.
create or replace function public.rbr_report_action(p_report uuid, p_action text, p_note text,
  p_outcome text default null, p_shared boolean default true, p_checked_area numeric default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles := rbr_private.me(); v_rp public.reports;
  v_level text; v_new text; v_type text;
begin
  select * into v_rp from public.reports where id = p_report for update;
  if v_rp.id is null or not rbr_private.is_report_officer(p_report) then perform rbr_private.fail('Laporan di luar kewenangan Anda.'); end if;
  if char_length(coalesce(trim(p_note),'')) < 2 then perform rbr_private.fail('Catatan wajib diisi.'); end if;
  v_new := v_rp.status;

  if v_me.role = 'admin_rt' then
    v_level := 'rt';
    if p_action = 'koreksi' then
      v_type := 'koreksi';
    else
      if v_rp.status not in ('submitted','under_rt_review','awaiting_clarification','mediation_rt') then
        perform rbr_private.fail('Laporan tidak lagi berada di tahap RT.');
      end if;
      case p_action
        when 'periksa' then v_new := 'under_rt_review'; v_type := 'pemeriksaan';
        when 'klarifikasi' then v_new := 'awaiting_clarification'; v_type := 'klarifikasi';
        when 'mediasi' then v_new := 'mediation_rt'; v_type := 'mediasi';
        when 'catatan' then v_new := case when v_rp.status = 'submitted' then 'under_rt_review' else v_rp.status end; v_type := 'catatan';
        when 'selesai' then v_new := 'resolved_rt'; v_type := 'hasil';
        when 'eskalasi' then v_new := 'escalated_to_village'; v_type := 'eskalasi';
        else perform rbr_private.fail('Tindakan tidak dikenal.');
      end case;
    end if;
  else
    v_level := 'desa';
    if p_action = 'koreksi' then
      v_type := 'koreksi';
    else
      if v_rp.status not in ('escalated_to_village','mediation_village') then
        perform rbr_private.fail('Perkara tidak lagi berada di tahap desa.');
      end if;
      case p_action
        when 'mediasi' then v_new := 'mediation_village'; v_type := 'mediasi';
        when 'minta_info' then v_new := 'mediation_village'; v_type := 'klarifikasi';
        when 'catatan' then v_type := 'catatan';
        when 'selesai' then v_new := 'resolved_village'; v_type := 'hasil';
        when 'tutup' then v_new := 'closed_unresolved'; v_type := 'penutupan';
        else perform rbr_private.fail('Tindakan tidak dikenal.');
      end case;
    end if;
  end if;

  if p_action in ('selesai','tutup') and coalesce(trim(p_outcome),'') = '' then
    perform rbr_private.fail('Tuliskan hasil administratif dan alasannya.');
  end if;

  insert into public.mediation_entries (report_id, level, officer_id, entry_type, note, outcome, shared_with_parties)
  values (p_report, v_level, v_me.id, v_type, trim(p_note), nullif(trim(p_outcome),''), coalesce(p_shared, true));

  update public.reports set status = v_new,
    escalated_at = case when v_new = 'escalated_to_village' then now() else escalated_at end,
    closed_at = case when v_new in ('resolved_rt','resolved_village','closed_unresolved') then now() else closed_at end
  where id = p_report;

  -- Hasil pemeriksaan luas dicatat terpisah dari luas yang dinyatakan pemohon
  if v_level = 'rt' and p_checked_area is not null and v_rp.category = 'luas' then
    update public.requests set land_checked_area = p_checked_area, land_checked_note = trim(p_note)
    where id = coalesce(v_rp.request_id,
      (select request_id from public.activities where id = v_rp.activity_id),
      (select a.request_id from public.obligations o join public.activities a on a.id = o.activity_id where o.id = v_rp.obligation_id));
  end if;

  perform rbr_private.audit('report', p_report, v_type || '_' || v_level, p_note,
    jsonb_build_object('status_baru', v_new));
end $$;

-- =====================================================================
-- Hak eksekusi: hanya pengguna login; anon tidak dapat memanggil RPC
-- =====================================================================
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema rbr_private from public, anon;
grant execute on all functions in schema public to authenticated;
grant execute on all functions in schema rbr_private to authenticated;
revoke execute on function rbr_private.handle_new_user() from authenticated;
grant usage on schema rbr_private to supabase_auth_admin;
grant execute on function rbr_private.handle_new_user() to supabase_auth_admin;
