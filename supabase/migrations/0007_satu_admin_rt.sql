-- =====================================================================
-- Rakyat Bantu Rakyat — 0007 Satu Admin RT untuk beberapa RT
-- Admin RT yang rt_id-nya KOSONG mengelola semua RT di desanya.
-- Admin RT yang rt_id-nya terisi tetap hanya mengelola RT tersebut.
-- =====================================================================

alter table public.profiles drop constraint rt_wajib_kecuali_kades;
alter table public.profiles add constraint rt_wajib_kecuali_petugas
  check (role in ('kepala_desa', 'admin_rt') or rt_id is not null);

-- Apakah pengguna login adalah Admin RT yang berwenang atas RT ini?
create or replace function rbr_private.manages_rt(p_rt uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select rbr_private.my_role() = 'admin_rt' and p_rt is not null and (
    p_rt = rbr_private.my_rt()
    or (rbr_private.my_rt() is null
        and exists (select 1 from public.rt_units u where u.id = p_rt and u.village_id = rbr_private.my_village()))
  )
$$;

create or replace function rbr_private.can_view_request(p_request uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.requests r
    where r.id = p_request
      and (
        r.requester_id = (select auth.uid())
        or (r.status <> 'draft' and r.village_id = rbr_private.my_village() and (
              (r.invite_method = 'open' and rbr_private.my_role() = 'warga')
              or exists (select 1 from public.request_invitees i where i.request_id = r.id and i.invitee_id = (select auth.uid()))
              or exists (select 1 from public.applications a where a.request_id = r.id and a.applicant_id = (select auth.uid()))
              or rbr_private.manages_rt(r.rt_id)
              or (rbr_private.my_role() = 'kepala_desa' and exists (
                    select 1 from public.reports rp
                    left join public.activities ac on ac.id = rp.activity_id
                    left join public.obligations ob on ob.id = rp.obligation_id
                    left join public.activities ac2 on ac2.id = ob.activity_id
                    where rp.escalated_at is not null
                      and (rp.request_id = r.id or ac.request_id = r.id or ac2.request_id = r.id)))
        ))
      )
  )
$$;

create or replace function rbr_private.can_view_activity(p_activity uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select rbr_private.is_activity_party(p_activity)
      or exists (select 1 from public.activities a join public.requests r on r.id = a.request_id
                 where a.id = p_activity and rbr_private.manages_rt(r.rt_id))
      or exists (select 1 from public.activities a where a.id = p_activity
                 and rbr_private.my_role() = 'kepala_desa' and rbr_private.can_view_request(a.request_id))
$$;

create or replace function rbr_private.can_view_obligation(p_obligation uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.obligations o
    join public.activities a on a.id = o.activity_id
    join public.requests r on r.id = a.request_id
    where o.id = p_obligation and (
      (select auth.uid()) in (o.obligor_id, o.recipient_id)
      or rbr_private.manages_rt(r.rt_id)
      or (rbr_private.my_role() = 'kepala_desa' and exists (
            select 1 from public.reports rp where rp.obligation_id = o.id and rp.escalated_at is not null))
    )
  )
$$;

create or replace function rbr_private.is_report_officer(p_report uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.reports rp where rp.id = p_report and (
      rbr_private.manages_rt(rp.rt_id)
      or (rbr_private.my_role() = 'kepala_desa' and rp.village_id = rbr_private.my_village() and rp.escalated_at is not null)
    )
  )
$$;

-- Kebijakan RLS yang memakai wilayah RT
drop policy profil_baca on public.profiles;
create policy profil_baca on public.profiles for select to authenticated using (
  id = (select auth.uid())
  or (village_id = rbr_private.my_village() and status = 'active')
  or rbr_private.manages_rt(rt_id)
);

drop policy undangan_baca on public.request_invitees;
create policy undangan_baca on public.request_invitees for select to authenticated using (
  invitee_id = (select auth.uid())
  or exists (select 1 from public.requests r where r.id = request_id
             and (r.requester_id = (select auth.uid()) or rbr_private.manages_rt(r.rt_id)))
);

drop policy pendaftaran_baca on public.applications;
create policy pendaftaran_baca on public.applications for select to authenticated using (
  applicant_id = (select auth.uid())
  or exists (select 1 from public.requests r where r.id = request_id
             and (r.requester_id = (select auth.uid()) or rbr_private.manages_rt(r.rt_id)))
);

-- Fungsi RPC yang memeriksa wilayah Admin RT
create or replace function public.rbr_get_contact(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); ok boolean;
begin
  ok := p_user = me
    or exists (select 1 from public.profiles t where t.id = p_user and rbr_private.manages_rt(t.rt_id))
    or exists (select 1 from public.activities a join public.requests r on r.id = a.request_id
               join public.participants p1 on p1.activity_id = a.id
               where a.status <> 'cancelled' and p1.consent <> 'rejected'
                 and ((r.requester_id = me and p1.user_id = p_user) or (r.requester_id = p_user and p1.user_id = me)))
    or exists (select 1 from public.obligations o
               where (o.obligor_id = me and o.recipient_id = p_user) or (o.obligor_id = p_user and o.recipient_id = me));
  if not ok then return null; end if;
  return (select jsonb_build_object('phone', phone, 'address_note', address_note) from public.profiles where id = p_user);
end $$;

create or replace function public.rbr_set_warga_status(p_user uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_t public.profiles;
begin
  if v_me.role <> 'admin_rt' then perform rbr_private.fail('Hanya Admin RT yang dapat mengubah status warga.'); end if;
  if p_status not in ('active','inactive') then perform rbr_private.fail('Status tidak dikenal.'); end if;
  select * into v_t from public.profiles where id = p_user;
  if v_t.id is null or not rbr_private.manages_rt(v_t.rt_id) or v_t.role <> 'warga' then
    perform rbr_private.fail('Warga tidak ditemukan di wilayah Anda.');
  end if;
  update public.profiles set status = p_status where id = p_user;
  perform rbr_private.audit('profile', p_user, 'status_' || p_status, null, jsonb_build_object('sebelumnya', v_t.status));
end $$;

create or replace function public.rbr_rt_review(p_activity uuid, p_approve boolean, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_a public.activities; v_r public.requests;
begin
  select * into v_a from public.activities where id = p_activity for update;
  select * into v_r from public.requests where id = v_a.request_id;
  if v_a.id is null or not rbr_private.manages_rt(v_r.rt_id) then perform rbr_private.fail('Kegiatan ini di luar wilayah Anda.'); end if;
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
  elsif rbr_private.manages_rt(v_r.rt_id) then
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

-- Nama RT untuk profil Admin RT yang mengelola semua RT
create or replace function public.rbr_my_profile() returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(p) || jsonb_build_object(
    'rt_name', coalesce(rt.name, case when p.role = 'admin_rt' then 'Semua RT' end),
    'village_name', v.name)
  from public.profiles p
  join public.villages v on v.id = p.village_id
  left join public.rt_units rt on rt.id = p.rt_id
  where p.id = (select auth.uid())
$$;

revoke execute on function rbr_private.manages_rt(uuid) from public, anon;
grant execute on function rbr_private.manages_rt(uuid) to authenticated;
