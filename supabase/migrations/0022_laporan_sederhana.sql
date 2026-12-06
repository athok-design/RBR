-- =====================================================================
-- 0022: Laporan disederhanakan.
-- Kategori: luas_sawah, tidak_membalas, lainnya.
-- Status:   submitted (Baru) → under_rt_review (Diproses) → resolved_rt (Selesai).
-- Admin cukup: "catatan" (tindak lanjut) atau "selesai" (dengan hasil).
-- Bukti foto & tanggapan pihak terkait tetap ada.
-- =====================================================================

-- Data lama dipetakan ke kategori/status baru
update public.reports set category = 'tidak_membalas' where category in ('sakit','menolak_kewajiban');
update public.reports set category = 'lainnya' where category in ('data_warga','perhitungan');
update public.reports set status = 'under_rt_review' where status in ('awaiting_clarification','mediation_rt','escalated_to_village','mediation_village');
update public.reports set status = 'resolved_rt' where status in ('resolved_village','closed_unresolved');
update public.mediation_entries set entry_type = 'hasil' where entry_type = 'penutupan';
update public.mediation_entries set entry_type = 'catatan' where entry_type not in ('catatan','hasil');

alter table public.reports drop constraint if exists reports_category_check;
alter table public.reports add constraint reports_category_check check (category in ('luas_sawah','tidak_membalas','lainnya'));
alter table public.reports drop constraint if exists reports_status_check;
alter table public.reports add constraint reports_status_check check (status in ('submitted','under_rt_review','resolved_rt'));
alter table public.reports drop constraint if exists reports_target_check;
alter table public.reports add constraint reports_target_check check (
  request_id is not null or activity_id is not null or obligation_id is not null or field_id is not null
  or category in ('luas_sawah','lainnya'));
alter table public.mediation_entries drop constraint if exists mediation_entries_entry_type_check;
alter table public.mediation_entries add constraint mediation_entries_entry_type_check check (entry_type in ('catatan','hasil'));

-- ---------- Buat laporan ----------
create or replace function public.rbr_create_report(p_category text, p_description text, p_request uuid default null,
  p_activity uuid default null, p_obligation uuid default null, p_field uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_rq public.requests; v_id uuid; v_ok boolean := false;
  v_rt uuid; v_village uuid; v_f public.farm_fields; v_n int;
begin
  if v_me.role <> 'warga' then perform rbr_private.fail('Laporan dibuat oleh warga yang terkait.'); end if;
  if p_category not in ('luas_sawah','tidak_membalas','lainnya') then
    perform rbr_private.fail('Jenis laporan tidak dikenal.');
  end if;
  v_n := (p_request is not null)::int + (p_activity is not null)::int + (p_obligation is not null)::int + (p_field is not null)::int;
  if v_n > 1 then perform rbr_private.fail('Pilih satu catatan yang dilaporkan.'); end if;
  if v_n = 0 and p_category = 'tidak_membalas' then perform rbr_private.fail('Pilih kewajiban atau kegiatan yang dilaporkan.'); end if;

  if p_request is not null then
    select * into v_rq from public.requests where id = p_request;
    v_ok := v_rq.requester_id = v_me.id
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
    v_ok := true; v_rt := v_me.rt_id; v_village := v_me.village_id;
  end if;
  if not coalesce(v_ok, false) or v_rt is null then perform rbr_private.fail('Anda hanya dapat melaporkan catatan yang terkait dengan Anda.'); end if;
  if char_length(coalesce(trim(p_description),'')) < 10 then perform rbr_private.fail('Uraian minimal 10 karakter.'); end if;

  insert into public.reports (reporter_id, village_id, rt_id, request_id, activity_id, obligation_id, field_id, category, description)
  values (v_me.id, v_village, v_rt, p_request, p_activity, p_obligation, p_field, p_category, trim(p_description))
  returning id into v_id;
  if p_field is not null then
    update public.farm_fields set status = 'dalam_pemeriksaan' where id = p_field and status <> 'dalam_pemeriksaan';
    insert into public.farm_field_history (field_id, actor_id, action, note) values (p_field, v_me.id, 'dilaporkan', 'Laporan luas sawah salah dikirim');
  end if;
  perform rbr_private.audit('report', v_id, 'laporan_dikirim', null, jsonb_build_object('jenis', p_category));
  return v_id;
end $$;

-- ---------- Tindak lanjut Admin ----------
drop function if exists public.rbr_report_action(uuid, text, text, text, boolean, numeric);
create or replace function public.rbr_report_action(p_report uuid, p_action text, p_note text, p_outcome text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_rp public.reports; v_new text; v_type text;
begin
  select * into v_rp from public.reports where id = p_report for update;
  if v_rp.id is null or v_me.role <> 'admin_rt' or not rbr_private.is_report_officer(p_report) then
    perform rbr_private.fail('Laporan di luar kewenangan Anda.');
  end if;
  if v_rp.status = 'resolved_rt' then perform rbr_private.fail('Laporan sudah selesai.'); end if;
  if char_length(coalesce(trim(p_note),'')) < 2 then perform rbr_private.fail('Catatan wajib diisi.'); end if;
  case p_action
    when 'catatan' then v_new := 'under_rt_review'; v_type := 'catatan';
    when 'selesai' then v_new := 'resolved_rt'; v_type := 'hasil';
    else perform rbr_private.fail('Tindakan tidak dikenal.');
  end case;

  insert into public.mediation_entries (report_id, level, officer_id, entry_type, note, outcome, shared_with_parties)
  values (p_report, 'rt', v_me.id, v_type, trim(p_note),
          case when p_action = 'selesai' then nullif(trim(coalesce(p_outcome, p_note)),'') end, true);
  update public.reports set status = v_new,
    closed_at = case when v_new = 'resolved_rt' then now() else closed_at end
  where id = p_report;
  perform rbr_private.audit('report', p_report, v_type || '_rt', p_note, jsonb_build_object('status_baru', v_new));
end $$;
revoke execute on function public.rbr_report_action(uuid, text, text, text) from public, anon;
grant execute on function public.rbr_report_action(uuid, text, text, text) to authenticated;
