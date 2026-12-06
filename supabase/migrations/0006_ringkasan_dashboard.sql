-- =====================================================================
-- Rakyat Bantu Rakyat — 0006 Ringkasan dashboard (angka agregat saja)
-- Angka desa bersifat agregat (tanpa data pribadi), sehingga aman
-- ditampilkan ke semua warga aktif desa tersebut.
-- =====================================================================
create or replace function public.rbr_dashboard() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_total int; v_done int;
begin
  select count(*) filter (where o.status = 'fulfilled'), count(*)
    into v_done, v_total
  from public.obligations o
  join public.activities a on a.id = o.activity_id
  join public.requests r on r.id = a.request_id
  where r.village_id = v_me.village_id;

  return jsonb_build_object(
    'warga_aktif', (select count(*) from public.profiles
                    where village_id = v_me.village_id and role = 'warga' and status = 'active'),
    'kegiatan', (select count(*) from public.activities a join public.requests r on r.id = a.request_id
                 where r.village_id = v_me.village_id and a.status <> 'cancelled'),
    'kewajiban_saya', (select count(*) from public.obligations
                       where v_me.id in (obligor_id, recipient_id) and status <> 'fulfilled'),
    'tingkat_penyelesaian', case when v_total = 0 then null else round(100.0 * v_done / v_total) end,
    'perlu_tindakan',
      (select count(*) from public.request_invitees i join public.requests r on r.id = i.request_id
        where i.invitee_id = v_me.id and i.status = 'pending' and r.status in ('invited','selection'))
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

revoke execute on function public.rbr_dashboard() from public, anon;
grant execute on function public.rbr_dashboard() to authenticated;
