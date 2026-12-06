-- =====================================================================
-- 0025: Bantuan balasan lewat permintaan si penerima.
-- Contoh: B membantu A. Setelah kegiatan selesai, A berutang balasan ke B
-- (status kewajiban "awaiting_schedule" = menunggu permintaan B).
-- * Pembantu TIDAK lagi memilih tanggal balasan saat mendaftar.
-- * Saat B menerbitkan permintaan, semua yang berutang balasan ke B
--   (urut terlama, maksimal sebanyak kuota) otomatis masuk sebagai
--   "peserta balasan" dan MENGISI kuota (bukan menambah).
-- * Peserta balasan tetap menekan Setuju pada jadwal seperti peserta lain.
-- * Saat B mengonfirmasi pekerjaan selesai, utang balasan A tercatat
--   sudah dikerjakan (lalu tinggal tarif selisih, bila ada). Peserta
--   balasan tidak menimbulkan utang baru.
-- =====================================================================

alter table public.applications add column if not exists obligation_id uuid references public.obligations(id) on delete set null;
alter table public.obligations add column if not exists return_request_id uuid references public.requests(id) on delete set null;
create index if not exists applications_obligation_idx on public.applications(obligation_id);

-- Tautkan utang balasan ke permintaan si penerima (dipanggil saat permintaan terbit)
create or replace function rbr_private.link_returns(p_request uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_r public.requests; v_o record; v_n int := 0;
begin
  select * into v_r from public.requests where id = p_request;
  for v_o in
    select o.* from public.obligations o
    join public.profiles p on p.id = o.obligor_id and p.status = 'active'
    where o.recipient_id = v_r.requester_id and o.status = 'awaiting_schedule' and o.return_request_id is null
      and not exists (select 1 from public.applications a where a.request_id = p_request and a.applicant_id = o.obligor_id)
    order by o.created_at
  loop
    exit when v_n >= coalesce(v_r.capacity, 0);
    insert into public.applications (request_id, applicant_id, status, decided_at, obligation_id, decision_note)
    values (p_request, v_o.obligor_id, 'accepted', now(), v_o.id, 'Peserta balasan (otomatis)');
    update public.obligations set return_request_id = p_request where id = v_o.id;
    perform rbr_private.audit('obligation', v_o.id, 'balasan_ditautkan', null, jsonb_build_object('permintaan', p_request));
    v_n := v_n + 1;
  end loop;
end $$;

-- Lepas tautan (permintaan dibatalkan / disepakati uang pengganti)
create or replace function rbr_private.unlink_return(p_ob uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_o public.obligations;
begin
  select * into v_o from public.obligations where id = p_ob;
  if v_o.return_request_id is null then return; end if;
  delete from public.applications where request_id = v_o.return_request_id and obligation_id = p_ob;
  update public.obligations set return_request_id = null where id = p_ob;
end $$;

-- ---------- Daftar membantu: tanpa tanggal balasan ----------
create or replace function public.rbr_apply(p_request uuid, p_availability text, p_field uuid, p_return_date date default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_r public.requests; v_f public.farm_fields;
begin
  select * into v_r from public.requests where id = p_request;
  if v_r.id is null or v_r.village_id <> v_me.village_id then perform rbr_private.fail('Permintaan tidak ditemukan.'); end if;
  if v_me.role <> 'warga' or v_r.requester_id = v_me.id then perform rbr_private.fail('Anda tidak dapat mendaftar pada permintaan ini.'); end if;
  if v_r.status not in ('open','selection') then perform rbr_private.fail('Pendaftaran sudah ditutup.'); end if;
  if exists (select 1 from public.applications where request_id = p_request and applicant_id = v_me.id and obligation_id is not null) then
    perform rbr_private.fail('Anda sudah otomatis masuk sebagai peserta balasan di permintaan ini.');
  end if;
  v_f := rbr_private.own_field(p_field);
  if v_f.id is null then perform rbr_private.fail('Pilih sawah Anda yang akan dibantu balik oleh pemohon.'); end if;
  insert into public.applications (request_id, applicant_id, availability, helper_field_id, return_date)
  values (p_request, v_me.id, null, v_f.id, null)
  on conflict (request_id, applicant_id) do update
    set status = 'pending', availability = null, note = null, helper_field_id = excluded.helper_field_id,
        return_date = null, decided_at = null, decision_note = null;
  perform rbr_private.audit('request', p_request, 'pendaftaran_masuk', null,
    jsonb_build_object('warga', v_me.full_name, 'sawah', v_f.label, 'luas_m2', v_f.area_m2));
end $$;

create or replace function public.rbr_set_helper_field(p_request uuid, p_field uuid, p_return_date date default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_f public.farm_fields := rbr_private.own_field(p_field); v_n int := 0;
begin
  if v_f.id is null then perform rbr_private.fail('Pilih sawah Anda yang akan dibantu balik oleh pemohon.'); end if;
  update public.applications set helper_field_id = v_f.id
    where request_id = p_request and applicant_id = v_me.id and status = 'pending' and obligation_id is null;
  get diagnostics v_n = row_count;
  if v_n = 0 then perform rbr_private.fail('Sawah hanya bisa diubah sebelum pemohon menerima Anda.'); end if;
  perform rbr_private.audit('request', p_request, 'sawah_pembantu_dipilih', null,
    jsonb_build_object('warga', v_me.full_name, 'sawah', v_f.label, 'luas_m2', v_f.area_m2));
end $$;

create or replace function public.rbr_decide_application(p_application uuid, p_accept boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_a public.applications; v_r public.requests; v_name text;
begin
  select * into v_a from public.applications where id = p_application for update;
  select * into v_r from public.requests where id = v_a.request_id;
  if v_a.id is null or v_r.requester_id <> v_me.id then perform rbr_private.fail('Hanya pemohon yang dapat menerima/menolak pendaftar.'); end if;
  if v_a.obligation_id is not null then perform rbr_private.fail('Peserta balasan masuk otomatis dan tidak dapat diterima/ditolak.'); end if;
  if v_a.status = 'withdrawn' then perform rbr_private.fail('Pendaftar sudah membatalkan pendaftaran.'); end if;
  if v_r.status not in ('open','selection') then perform rbr_private.fail('Permintaan tidak lagi menerima perubahan peserta.'); end if;
  if p_accept and v_a.helper_field_id is null then
    perform rbr_private.fail('Pendaftar ini belum memilih sawahnya. Minta ia melengkapinya dulu.');
  end if;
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

create or replace function public.rbr_withdraw_application(p_request uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me();
begin
  if exists (select 1 from public.applications where request_id = p_request and applicant_id = v_me.id and obligation_id is not null) then
    perform rbr_private.fail('Anda peserta balasan (berutang balasan ke pemohon), jadi tidak dapat membatalkan. Bila berhalangan, tolak jadwalnya di halaman kegiatan.');
  end if;
  if exists (select 1 from public.activities a join public.participants p on p.activity_id = a.id
             where a.request_id = p_request and p.user_id = v_me.id and a.status <> 'cancelled') then
    perform rbr_private.fail('Anda sudah terpilih sebagai peserta. Tolak rincian di halaman kegiatan bila berhalangan.');
  end if;
  update public.applications set status = 'withdrawn' where request_id = p_request and applicant_id = v_me.id;
  if not found then perform rbr_private.fail('Pendaftaran tidak ditemukan.'); end if;
  perform rbr_private.audit('request', p_request, 'pendaftaran_dibatalkan', null, jsonb_build_object('warga', v_me.full_name));
end $$;

-- ---------- Ajukan jadwal: peserta balasan wajib ikut ----------
create or replace function public.rbr_propose_schedule(p_request uuid, p_participants uuid[], p_scheduled_at timestamptz, p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me public.profiles := rbr_private.me();
  v_r public.requests; v_a public.activities; v_u uuid; v_n int;
begin
  select * into v_r from public.requests where id = p_request for update;
  if v_r.id is null or v_r.requester_id <> v_me.id then perform rbr_private.fail('Hanya pemohon yang dapat memilih peserta dan jadwal.'); end if;
  if v_r.status not in ('open','selection','scheduled') then perform rbr_private.fail('Status permintaan tidak memungkinkan pengajuan jadwal.'); end if;
  select * into v_a from public.activities where request_id = p_request for update;
  if v_a.id is not null and v_a.status not in ('awaiting_participant_consent','scheduled') then
    perform rbr_private.fail('Kegiatan sudah berjalan/selesai sehingga jadwal tidak dapat diubah.');
  end if;

  v_n := coalesce(array_length(p_participants, 1), 0);
  if v_n = 0 then perform rbr_private.fail('Pilih minimal satu peserta.'); end if;
  if v_n <> v_r.capacity then perform rbr_private.fail(format('Peserta harus tepat %s orang (ditetapkan Admin). Saat ini dipilih %s orang.', v_r.capacity, v_n)); end if;
  if p_scheduled_at is null or (p_scheduled_at at time zone 'Asia/Jakarta')::date < rbr_private.today_wib() then
    perform rbr_private.fail('Jadwal tidak boleh sebelum hari ini.');
  end if;

  foreach v_u in array p_participants loop
    if not exists (select 1 from public.applications where request_id = p_request and applicant_id = v_u and status = 'accepted') then
      perform rbr_private.fail('Peserta harus dari pendaftar yang sudah Anda terima atau peserta balasan.');
    end if;
  end loop;
  if exists (select 1 from public.applications where request_id = p_request and obligation_id is not null and status = 'accepted'
             and not (applicant_id = any(p_participants))) then
    perform rbr_private.fail('Peserta balasan (warga yang berutang balasan kepada Anda) wajib ikut dipilih.');
  end if;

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

-- ---------- Pekerjaan selesai ----------
create or replace function public.rbr_confirm_done(p_activity uuid, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_a public.activities; v_r public.requests; v_p record; v_ob uuid; v_n int;
  v_src public.farm_fields; v_hf uuid; v_ret numeric; v_debt uuid;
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

  select * into v_src from public.farm_fields where id = v_r.field_id;
  select count(*) into v_n from public.participants where activity_id = p_activity and consent = 'agreed';
  for v_p in select user_id from public.participants where activity_id = p_activity and consent = 'agreed' loop
    select obligation_id into v_debt from public.applications where request_id = v_r.id and applicant_id = v_p.user_id;
    if v_debt is not null then
      -- Peserta balasan: utang balasannya lunas (tinggal tarif selisih bila ada)
      update public.obligations set status = 'awaiting_payment', scheduled_at = v_a.scheduled_at, done_marked_at = now()
        where id = v_debt and status = 'awaiting_schedule';
      if found then
        perform rbr_private.audit('obligation', v_debt, 'balasan_dikonfirmasi', null, jsonb_build_object('kegiatan', p_activity));
        perform rbr_private.settle_obligation(v_debt);
      end if;
      continue;
    end if;
    v_hf := (select helper_field_id from public.applications where request_id = v_r.id and applicant_id = v_p.user_id);
    select area_m2 into v_ret from public.farm_fields where id = v_hf;
    v_ob := null;
    insert into public.obligations (activity_id, obligor_id, recipient_id, work_summary, terms, status,
                                    source_land_m2, source_participants, source_field_id, return_field_id, return_land_m2)
    values (p_activity, v_r.requester_id, v_p.user_id, coalesce(v_r.return_agreement, 'Bantuan balasan'), v_r.return_terms,
            'awaiting_schedule', v_src.area_m2, v_n, v_src.id, v_hf, v_ret)
    on conflict do nothing returning id into v_ob;
    if v_ob is not null then
      perform rbr_private.audit('obligation', v_ob, 'kewajiban_tercatat', null, jsonb_build_object('asal_kegiatan', p_activity));
      perform rbr_private.auto_adjustment(v_ob, v_me.id);
    end if;
  end loop;
end $$;

-- ---------- Batal permintaan: lepas peserta balasan ----------
create or replace function public.rbr_cancel_request(p_request uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_r public.requests; v_o record;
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
  for v_o in select id from public.obligations where return_request_id = p_request loop
    perform rbr_private.unlink_return(v_o.id);
  end loop;
  perform rbr_private.audit('request', p_request, 'dibatalkan', p_reason);
end $$;

-- ---------- Uang pengganti: lepas dari permintaan bila belum masuk jadwal ----------
create or replace function public.rbr_compensation_propose(p_ob uuid, p_amount numeric, p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_o public.obligations := rbr_private.lock_obligation_as_party(p_ob); v_id uuid;
begin
  if v_o.status not in ('awaiting_schedule','scheduled') then perform rbr_private.fail('Kompensasi tidak dapat diusulkan pada status ini.'); end if;
  if v_o.return_request_id is not null and exists (
       select 1 from public.activities a join public.participants p on p.activity_id = a.id
       where a.request_id = v_o.return_request_id and p.user_id = v_o.obligor_id and a.status <> 'cancelled') then
    perform rbr_private.fail('Balasan ini sudah masuk jadwal kegiatan. Tolak jadwalnya dulu di halaman kegiatan bila tidak bisa hadir.');
  end if;
  if p_amount is null or p_amount <= 0 then perform rbr_private.fail('Nominal harus lebih dari 0.'); end if;
  perform rbr_private.unlink_return(p_ob);
  insert into public.compensation_agreements (obligation_id, amount, note, proposed_by, obligor_agreed_at, recipient_agreed_at)
  values (p_ob, round(p_amount), nullif(trim(p_note),''), v_me.id,
          case when v_me.id = v_o.obligor_id then now() end,
          case when v_me.id = v_o.recipient_id then now() end)
  returning id into v_id;
  update public.obligations set status = 'awaiting_party_consent' where id = p_ob;
  perform rbr_private.audit('obligation', p_ob, 'kompensasi_diusulkan', p_note, jsonb_build_object('nominal', round(p_amount)));
  return v_id;
end $$;

-- ---------- Terbitkan permintaan: tautkan utang balasan ----------
do $$
declare def text;
begin
  select pg_get_functiondef('public.rbr_save_request(uuid,jsonb,boolean)'::regprocedure) into def;
  def := replace(def,
    $q$    update public.requests set status = 'open', published_at = now() where id = v_id;$q$,
    $q$    update public.requests set status = 'open', published_at = now() where id = v_id;
    perform rbr_private.link_returns(v_id);$q$);
  if position('link_returns' in def) = 0 then raise exception 'rbr_save_request tidak berubah'; end if;
  execute def;
end $$;

-- Usulan jadwal balasan manual tidak dipakai lagi (balasan selalu lewat permintaan)
drop function if exists public.rbr_obligation_propose_schedule(uuid, timestamptz, text, numeric, numeric);
drop function if exists public.rbr_obligation_accept_schedule(uuid);
drop function if exists public.rbr_obligation_mark_done(uuid, numeric, numeric);
