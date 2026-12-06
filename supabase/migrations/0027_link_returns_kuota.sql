-- 0027: link_returns menghitung peserta balasan yang sudah tertaut (kuota tidak terlampaui)
-- dan mengubah pendaftaran biasa milik si pengutang menjadi peserta balasan.
create or replace function rbr_private.link_returns(p_request uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_r public.requests; v_o record; v_n int;
begin
  select * into v_r from public.requests where id = p_request;
  select count(*) into v_n from public.applications where request_id = p_request and obligation_id is not null;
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
end $$;
