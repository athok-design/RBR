-- 0039: (3+6) Peserta balasan otomatis wajib konfirmasi hadir (Bisa/Tidak), dan konfirmasi
--        ulang setiap kali jadwal berubah. Penyelesaian kegiatan diblokir bila masih ada
--        peserta yang belum mengonfirmasi.
create or replace function rbr_private.auto_schedule(p_request uuid)
 returns void language plpgsql security definer set search_path to '' as $function$
declare v_r public.requests; v_n int; v_a public.activities; v_at timestamptz; v_old_at timestamptz; v_changed boolean;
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
    v_changed := true;
  else
    v_old_at := v_a.scheduled_at;
    update public.activities set scheduled_at = v_at, schedule_note = v_r.notes, status = 'scheduled',
      requester_confirmed_at = now(), version = version + 1
    where id = v_a.id returning * into v_a;
    v_changed := (v_old_at is distinct from v_at);
  end if;
  delete from public.participants p where p.activity_id = v_a.id
    and not exists (select 1 from public.applications a where a.request_id = p_request and a.applicant_id = p.user_id and a.status = 'accepted');
  insert into public.participants (activity_id, user_id, consent, responded_at)
  select v_a.id, a.applicant_id,
         case when a.obligation_id is not null then 'pending' else 'agreed' end,
         case when a.obligation_id is not null then null else now() end
  from public.applications a where a.request_id = p_request and a.status = 'accepted'
  on conflict (activity_id, user_id) do update set
    consent = case when excluded.consent = 'agreed' then 'agreed'
                   when v_changed then 'pending'
                   else public.participants.consent end,
    responded_at = case when excluded.consent = 'agreed' then now()
                        when v_changed then null
                        else public.participants.responded_at end;
  update public.requests set status = 'scheduled' where id = p_request;
  perform rbr_private.audit('activity', v_a.id, 'kegiatan_terjadwal', null, jsonb_build_object('jadwal', v_at, 'jumlah_peserta', v_n));
end $function$;

create or replace function public.rbr_confirm_done(p_activity uuid, p_note text default null::text)
 returns void language plpgsql security definer set search_path to '' as $function$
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
  if exists (select 1 from public.participants where activity_id = p_activity and consent = 'pending') then
    perform rbr_private.fail('Masih ada peserta balasan yang belum mengonfirmasi kehadiran. Minta mereka menekan "Bisa, saya hadir" atau menyatakan tidak bisa dulu.');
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
      perform rbr_private.link_returns(rq.id) from public.requests rq
        where rq.requester_id = v_p.user_id and rq.status = 'open'
          and not exists (select 1 from public.activities ac where ac.request_id = rq.id)
          and (select count(*) from public.applications ap where ap.request_id = rq.id and ap.obligation_id is not null) < rq.capacity;
    end if;
  end loop;
end $function$;
