-- =====================================================================
-- 0036: Terima pendaftar = langsung jadi peserta.
-- * Pemohon menekan Terima → pendaftar jadi peserta (kuota dicek).
-- * Begitu jumlah peserta (pendaftar diterima + peserta balasan) PAS,
--   kegiatan otomatis terjadwal pada tanggal & jam permintaan.
-- * Pemohon menolak peserta yang sudah terjadwal → ia keluar, kegiatan
--   kembali menunggu pengganti.
-- =====================================================================

create or replace function rbr_private.auto_schedule(p_request uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_r public.requests; v_n int; v_a public.activities; v_at timestamptz;
begin
  select * into v_r from public.requests where id = p_request for update;
  if v_r.id is null or v_r.status not in ('open','selection') or v_r.date_start is null then return; end if;
  select count(*) into v_n from public.applications where request_id = p_request and status = 'accepted';
  if v_n <> v_r.capacity then return; end if;
  v_at := (v_r.date_start + v_r.work_time) at time zone 'Asia/Jakarta';

  select * into v_a from public.activities where request_id = p_request;
  if v_a.id is null then
    insert into public.activities (request_id, scheduled_at, schedule_note, agreement_summary, requester_confirmed_at, status)
    values (p_request, v_at, v_r.notes, v_r.return_agreement, now(), 'scheduled')
    returning * into v_a;
  else
    update public.activities set scheduled_at = v_at, schedule_note = v_r.notes, status = 'scheduled',
      requester_confirmed_at = now(), version = version + 1
    where id = v_a.id returning * into v_a;
  end if;
  delete from public.participants p where p.activity_id = v_a.id
    and not exists (select 1 from public.applications a where a.request_id = p_request and a.applicant_id = p.user_id and a.status = 'accepted');
  insert into public.participants (activity_id, user_id, consent, responded_at)
  select v_a.id, a.applicant_id, 'agreed', now() from public.applications a where a.request_id = p_request and a.status = 'accepted'
  on conflict (activity_id, user_id) do update set consent = 'agreed', responded_at = now();
  update public.requests set status = 'scheduled' where id = p_request;
  perform rbr_private.audit('activity', v_a.id, 'kegiatan_terjadwal', null, jsonb_build_object('jadwal', v_at, 'jumlah_peserta', v_n));
end $$;

create or replace function public.rbr_decide_application(p_application uuid, p_accept boolean, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_a public.applications; v_r public.requests; v_name text; v_n int; v_act public.activities;
begin
  select * into v_a from public.applications where id = p_application for update;
  select * into v_r from public.requests where id = v_a.request_id for update;
  if v_a.id is null or v_r.requester_id <> v_me.id then perform rbr_private.fail('Hanya pemohon yang dapat menerima/menolak pendaftar.'); end if;
  if v_a.obligation_id is not null then perform rbr_private.fail('Peserta balasan masuk otomatis dan tidak dapat diterima/ditolak.'); end if;
  if v_a.status = 'withdrawn' then perform rbr_private.fail('Pendaftar sudah membatalkan pendaftaran.'); end if;
  if v_r.status not in ('open','selection','scheduled') then perform rbr_private.fail('Permintaan tidak lagi menerima perubahan peserta.'); end if;
  select * into v_act from public.activities where request_id = v_r.id;
  if v_act.id is not null and v_act.status not in ('awaiting_participant_consent','scheduled') then
    perform rbr_private.fail('Kegiatan sudah berjalan atau selesai.');
  end if;

  if p_accept then
    if v_a.helper_field_id is null then perform rbr_private.fail('Pendaftar ini belum memilih sawahnya. Minta ia melengkapinya dulu.'); end if;
    if v_a.status <> 'accepted' then
      select count(*) into v_n from public.applications where request_id = v_r.id and status = 'accepted';
      if v_n >= v_r.capacity then perform rbr_private.fail(format('Kuota sudah penuh (%s orang).', v_r.capacity)); end if;
    end if;
  else
    -- Peserta yang sudah terjadwal ditolak: keluar, kegiatan menunggu pengganti
    if v_act.id is not null then
      delete from public.participants where activity_id = v_act.id and user_id = v_a.applicant_id;
      if found then
        update public.activities set status = 'awaiting_participant_consent' where id = v_act.id;
        update public.requests set status = 'selection' where id = v_r.id;
      end if;
    end if;
  end if;

  update public.applications set status = case when p_accept then 'accepted' else 'rejected' end,
    decided_at = now(), decision_note = nullif(trim(p_note),'') where id = p_application;
  select full_name into v_name from public.profiles where id = v_a.applicant_id;
  perform rbr_private.audit('request', v_r.id, case when p_accept then 'pendaftar_diterima' else 'pendaftar_ditolak' end,
    p_note, jsonb_build_object('warga', v_name));
  if p_accept then perform rbr_private.auto_schedule(v_r.id); end if;
end $$;

-- Peserta balasan yang tertaut ikut dihitung; bila langsung pas, otomatis terjadwal
create or replace function rbr_private.link_returns(p_request uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_r public.requests; v_o record; v_n int;
begin
  select * into v_r from public.requests where id = p_request;
  select count(*) into v_n from public.applications where request_id = p_request and status = 'accepted';
  for v_o in
    select o.* from public.obligations o
    join public.profiles p on p.id = o.obligor_id and p.status = 'active'
    where o.recipient_id = v_r.requester_id and o.status = 'awaiting_schedule' and o.return_request_id is null
      and not exists (select 1 from public.applications a where a.request_id = p_request and a.applicant_id = o.obligor_id and a.obligation_id is not null)
    order by o.created_at
  loop
    exit when v_n >= coalesce(v_r.capacity, 0);
    insert into public.applications (request_id, applicant_id, status, decided_at, obligation_id, decision_note)
    values (p_request, v_o.obligor_id, 'accepted', now(), v_o.id, 'Peserta balasan (otomatis)')
    on conflict (request_id, applicant_id) do update
      set status = 'accepted', decided_at = now(), obligation_id = excluded.obligation_id, decision_note = excluded.decision_note;
    update public.obligations set return_request_id = p_request where id = v_o.id;
    perform rbr_private.audit('obligation', v_o.id, 'balasan_ditautkan', null, jsonb_build_object('permintaan', p_request));
    v_n := v_n + 1;
  end loop;
  perform rbr_private.auto_schedule(p_request);
end $$;
