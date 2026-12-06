-- =====================================================================
-- Rakyat Bantu Rakyat — 0020 Notifikasi dalam aplikasi (lonceng).
-- Setiap catatan riwayat (audit_events) dikirim ke pihak terkait,
-- kecuali orang yang melakukannya.
-- =====================================================================

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  event_id uuid not null references public.audit_events(id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, event_id)
);
create index on public.notifications (user_id, read_at, created_at desc);

alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
create policy notif_baca on public.notifications for select to authenticated using (user_id = (select auth.uid()));

-- Penerima notifikasi untuk satu catatan riwayat
create or replace function rbr_private.notif_recipients(e public.audit_events) returns setof uuid
language plpgsql stable security definer set search_path = '' as $$
declare v_req uuid; v_village uuid;
begin
  if e.object_type = 'request' then
    if e.action = 'diterbitkan' then
      return query select invitee_id from public.request_invitees where request_id = e.object_id;
    elsif e.action in ('pendaftar_diterima','pendaftar_ditolak') then
      return query select applicant_id from public.applications where request_id = e.object_id
        order by decided_at desc nulls last limit 1;
    elsif e.action = 'dibatalkan' then
      return query select applicant_id from public.applications where request_id = e.object_id and status in ('pending','accepted')
        union select invitee_id from public.request_invitees where request_id = e.object_id;
    else
      return query select requester_id from public.requests where id = e.object_id;
    end if;
  elsif e.object_type = 'activity' then
    select request_id into v_req from public.activities where id = e.object_id;
    if e.action in ('peserta_setuju','peserta_menolak') then
      return query select requester_id from public.requests where id = v_req;
    else
      return query select requester_id from public.requests where id = v_req
        union select user_id from public.participants where activity_id = e.object_id;
    end if;
  elsif e.object_type = 'obligation' then
    return query select obligor_id from public.obligations where id = e.object_id
      union select recipient_id from public.obligations where id = e.object_id;
  elsif e.object_type = 'report' then
    select village_id into v_village from public.reports where id = e.object_id;
    return query select reporter_id from public.reports where id = e.object_id
      union select id from public.profiles where role = 'admin_rt' and village_id = v_village and status = 'active';
  elsif e.object_type = 'profile' and e.action in ('status_active','status_inactive') then
    return query select e.object_id;
  end if;
end $$;

create or replace function rbr_private.notify_from_audit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (user_id, event_id)
  select distinct u, new.id from rbr_private.notif_recipients(new) u
  where u is not null and u is distinct from new.actor_id
  on conflict do nothing;
  return new;
end $$;

-- Ditunda sampai akhir transaksi agar data terkait (mis. peserta) sudah tersimpan
create constraint trigger audit_notifikasi after insert on public.audit_events
  deferrable initially deferred
  for each row execute function rbr_private.notify_from_audit();

-- Daftar notifikasi saya (dengan teks riwayat & nama pelaku)
create or replace function public.rbr_my_notifications(p_limit int default 50) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) from (
    select n.id, n.read_at, n.created_at, e.object_type, e.object_id, e.action, e.note, e.metadata,
           a.full_name as actor_name
    from public.notifications n
    join public.audit_events e on e.id = n.event_id
    left join public.profiles a on a.id = e.actor_id
    where n.user_id = (select auth.uid())
    order by n.created_at desc
    limit least(coalesce(p_limit, 50), 200)
  ) x
$$;

create or replace function public.rbr_read_notifications() returns void
language sql security definer set search_path = '' as $$
  update public.notifications set read_at = now() where user_id = (select auth.uid()) and read_at is null
$$;

revoke all on function public.rbr_my_notifications(int), public.rbr_read_notifications() from public, anon;
grant execute on function public.rbr_my_notifications(int), public.rbr_read_notifications() to authenticated;
