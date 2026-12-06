-- =====================================================================
-- Rakyat Bantu Rakyat — 0015 Pembantu memilih sawahnya, tarif selisih otomatis
-- Selisih dihitung dari luas bidang sawah terdaftar: sawah pemohon (dipilih di
-- permintaan) vs sawah masing-masing pembantu (dipilih saat daftar/terima
-- undangan). Pemilik sawah lebih luas membayar selisih kepada pemilik sawah
-- yang lebih sempit, memakai tarif aktif dari Admin. Tagihan tercatat otomatis
-- saat kegiatan selesai (kewajiban balasan dibuat). Panjang × lebar lahan
-- balasan tidak lagi dipakai.
-- =====================================================================

alter table public.applications add column helper_field_id uuid references public.farm_fields(id);
alter table public.request_invitees add column helper_field_id uuid references public.farm_fields(id);

-- Luas balasan kini = luas sawah pembantu (bukan panjang × lebar)
alter table public.obligations drop column return_land_m2;
alter table public.obligations add column return_land_m2 numeric;
alter table public.obligations add column source_field_id uuid references public.farm_fields(id);
alter table public.obligations add column return_field_id uuid references public.farm_fields(id);

-- Sawah milik sendiri yang masih aktif
create or replace function rbr_private.own_field(p_field uuid) returns public.farm_fields
language sql stable security definer set search_path = '' as $$
  select * from public.farm_fields where id = p_field and owner_id = (select auth.uid()) and is_active
$$;

-- ---------- Daftar sebagai pembantu: wajib pilih sawah ----------
drop function if exists public.rbr_apply(uuid, text, text);
create or replace function public.rbr_apply(p_request uuid, p_availability text, p_field uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_r public.requests; v_f public.farm_fields;
begin
  select * into v_r from public.requests where id = p_request;
  if v_r.id is null or v_r.village_id <> v_me.village_id or v_r.invite_method <> 'open' then
    perform rbr_private.fail('Permintaan tidak ditemukan.');
  end if;
  if v_me.role <> 'warga' or v_r.requester_id = v_me.id then perform rbr_private.fail('Anda tidak dapat mendaftar pada permintaan ini.'); end if;
  if v_r.status not in ('open','selection') then perform rbr_private.fail('Pendaftaran sudah ditutup.'); end if;
  v_f := rbr_private.own_field(p_field);
  if v_f.id is null then perform rbr_private.fail('Pilih sawah Anda yang akan dibantu balik oleh pemohon.'); end if;
  insert into public.applications (request_id, applicant_id, availability, helper_field_id)
  values (p_request, v_me.id, nullif(trim(p_availability),''), v_f.id)
  on conflict (request_id, applicant_id) do update
    set status = 'pending', availability = excluded.availability, note = null,
        helper_field_id = excluded.helper_field_id, decided_at = null, decision_note = null;
  perform rbr_private.audit('request', p_request, 'pendaftaran_masuk', null,
    jsonb_build_object('warga', v_me.full_name, 'sawah', v_f.label, 'luas_m2', v_f.area_m2));
end $$;
revoke all on function public.rbr_apply(uuid,text,uuid) from public, anon;
grant execute on function public.rbr_apply(uuid,text,uuid) to authenticated;

-- ---------- Terima undangan: wajib pilih sawah ----------
drop function if exists public.rbr_respond_invite(uuid, boolean, text);
create or replace function public.rbr_respond_invite(p_request uuid, p_accept boolean, p_availability text, p_field uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_r public.requests; v_f public.farm_fields;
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
  if p_accept then
    v_f := rbr_private.own_field(p_field);
    if v_f.id is null then perform rbr_private.fail('Pilih sawah Anda yang akan dibantu balik oleh pemohon.'); end if;
  end if;
  update public.request_invitees set status = case when p_accept then 'accepted' else 'declined' end,
    availability = nullif(trim(p_availability),''), helper_field_id = v_f.id, responded_at = now()
  where request_id = p_request and invitee_id = v_me.id;
  perform rbr_private.audit('request', p_request, case when p_accept then 'undangan_diterima' else 'undangan_ditolak' end,
    null, jsonb_build_object('warga', v_me.full_name));
end $$;
revoke all on function public.rbr_respond_invite(uuid,boolean,text,uuid) from public, anon;
grant execute on function public.rbr_respond_invite(uuid,boolean,text,uuid) to authenticated;

-- ---------- Perhitungan selisih (luas sawah terdaftar) ----------
create or replace function rbr_private.adjustment_calc(p_ob uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_o public.obligations; v_rate public.adjustment_rates; v_village uuid; v_diff numeric; v_unit_m2 numeric;
  v_amount numeric; v_payer uuid; v_payee uuid; v_src numeric; v_ret numeric; v_obn text; v_ren text;
  v_sf text; v_rf text;
begin
  select o.* into v_o from public.obligations o where o.id = p_ob;
  select r.village_id into v_village from public.activities a join public.requests r on r.id = a.request_id where a.id = v_o.activity_id;
  select * into v_rate from public.adjustment_rates where village_id = v_village and is_active;
  select full_name into v_obn from public.profiles where id = v_o.obligor_id;
  select full_name into v_ren from public.profiles where id = v_o.recipient_id;
  select label into v_sf from public.farm_fields where id = v_o.source_field_id;
  select label into v_rf from public.farm_fields where id = v_o.return_field_id;
  v_src := v_o.source_land_m2; v_ret := v_o.return_land_m2;

  if v_src is null then return jsonb_build_object('siap', false, 'alasan', 'Sawah pemohon belum tercatat.'); end if;
  if v_ret is null then return jsonb_build_object('siap', false, 'alasan', 'Sawah pembantu belum dipilih.'); end if;
  if v_rate.id is null then return jsonb_build_object('siap', false, 'alasan', 'Belum ada tarif acuan aktif. Atur di menu Tarif.'); end if;

  v_diff := abs(v_src - v_ret);
  v_unit_m2 := case v_rate.unit when 'ha' then 10000 when 'are' then 100 else 1 end;
  v_amount := round(v_diff / v_unit_m2 * v_rate.amount);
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
    'basis', format('Sawah %s (%s) %s m²; sawah %s (%s) %s m². Selisih %s m² × Rp%s per %s. Sawah lebih luas membayar ke sawah lebih sempit.',
      v_obn, coalesce(v_sf, '-'), v_src, v_ren, coalesce(v_rf, '-'), v_ret, v_diff, v_rate.amount, v_rate.unit)
  );
end $$;

-- Catat tarif selisih otomatis (dipanggil saat kewajiban dibuat)
create or replace function rbr_private.auto_adjustment(p_ob uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_c jsonb := rbr_private.adjustment_calc(p_ob);
begin
  if not (v_c->>'siap')::boolean then return; end if;
  update public.obligation_adjustments set is_current = false where obligation_id = p_ob and is_current;
  insert into public.obligation_adjustments (obligation_id, source_land_m2, return_land_m2, diff_m2, rate_id, rate_amount, rate_unit,
    amount, payer_id, payee_id, basis, note, set_by)
  values (p_ob, (v_c->>'source_land_m2')::numeric, (v_c->>'return_land_m2')::numeric, (v_c->>'diff_m2')::numeric,
    (v_c->>'rate_id')::uuid, (v_c->>'rate_amount')::numeric, v_c->>'rate_unit', (v_c->>'amount')::numeric,
    nullif(v_c->>'payer_id','')::uuid, nullif(v_c->>'payee_id','')::uuid, v_c->>'basis', 'Dihitung otomatis dari luas sawah terdaftar', p_actor);
  perform rbr_private.audit('obligation', p_ob, 'penyesuaian_ditetapkan', 'otomatis',
    jsonb_build_object('nominal', v_c->'amount', 'selisih_m2', v_c->'diff_m2'));
end $$;

-- ---------- Kegiatan selesai → kewajiban + tarif selisih per pembantu ----------
create or replace function public.rbr_confirm_done(p_activity uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_a public.activities; v_r public.requests; v_p record; v_ob uuid; v_n int;
  v_src public.farm_fields; v_hf uuid; v_ret numeric;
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
    v_hf := coalesce(
      (select helper_field_id from public.applications where request_id = v_r.id and applicant_id = v_p.user_id),
      (select helper_field_id from public.request_invitees where request_id = v_r.id and invitee_id = v_p.user_id));
    select area_m2 into v_ret from public.farm_fields where id = v_hf;
    v_ob := null;
    insert into public.obligations (activity_id, obligor_id, recipient_id, work_summary, terms, status,
                                    source_land_m2, source_participants, source_field_id, return_field_id, return_land_m2)
    values (p_activity, v_r.requester_id, v_p.user_id, coalesce(v_r.return_agreement, 'Bantuan balasan'),
            v_r.return_terms, 'awaiting_schedule', v_src.area_m2, v_n, v_src.id, v_hf, v_ret)
    on conflict do nothing returning id into v_ob;
    if v_ob is not null then
      perform rbr_private.audit('obligation', v_ob, 'kewajiban_tercatat', null, jsonb_build_object('asal_kegiatan', p_activity));
      perform rbr_private.auto_adjustment(v_ob, v_me.id);
    end if;
  end loop;
end $$;

-- ---------- Jadwal balasan: tanpa panjang × lebar ----------
create or replace function public.rbr_obligation_propose_schedule(p_ob uuid, p_at timestamptz, p_note text, p_length numeric default null, p_width numeric default null)
returns void language plpgsql security definer set search_path = '' as $$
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

create or replace function public.rbr_obligation_mark_done(p_ob uuid, p_length numeric default null, p_width numeric default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_o public.obligations := rbr_private.lock_obligation_as_party(p_ob);
begin
  if v_o.obligor_id <> v_me.id then perform rbr_private.fail('Hanya pihak yang berkewajiban yang menandai pekerjaan selesai.'); end if;
  if v_o.status not in ('scheduled','in_progress') then perform rbr_private.fail('Kewajiban belum terjadwal.'); end if;
  update public.obligations set status = 'awaiting_confirmation', done_marked_at = now() where id = p_ob;
  perform rbr_private.audit('obligation', p_ob, 'ditandai_selesai');
end $$;

-- ---------- Admin: hitung ulang/koreksi kapan saja (kecuali ditutup kompensasi) ----------
do $$
declare def text;
begin
  select pg_get_functiondef('public.rbr_set_adjustment(uuid,text,text)'::regprocedure) into def;
  def := replace(def, $q$if v_o.status not in ('scheduled','in_progress','awaiting_confirmation','fulfilled') then$q$,
                      $q$if v_o.status in ('cancelled') then$q$);
  def := replace(def, 'Penyesuaian ditetapkan setelah jadwal dan luas lahan balasan disepakati.', 'Kewajiban sudah dibatalkan.');
  execute def;

  -- Permintaan wajib memilih bidang sawah pemohon sebelum diterbitkan
  select pg_get_functiondef('public.rbr_save_request(uuid,jsonb,boolean,uuid[])'::regprocedure) into def;
  def := replace(def, 'if v_r.location is null or v_r.land_length_m is null',
                      'if v_r.field_id is null then perform rbr_private.fail(''Pilih bidang sawah Anda yang akan dikerjakan.''); end if;
    if v_r.location is null or v_r.land_length_m is null');
  execute def;
end $$;

-- 0016: pembantu dapat memilih/mengubah sawahnya selama pendaftaran menunggu/diterima
create or replace function public.rbr_set_helper_field(p_request uuid, p_field uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_f public.farm_fields := rbr_private.own_field(p_field); v_n int := 0; v_m int := 0;
begin
  if v_f.id is null then perform rbr_private.fail('Pilih sawah Anda yang akan dibantu balik oleh pemohon.'); end if;
  if exists (select 1 from public.activities where request_id = p_request and status = 'completed') then
    perform rbr_private.fail('Kegiatan sudah selesai; sawah tidak dapat diubah lagi.');
  end if;
  update public.applications set helper_field_id = v_f.id
    where request_id = p_request and applicant_id = v_me.id and status in ('pending','accepted');
  get diagnostics v_n = row_count;
  update public.request_invitees set helper_field_id = v_f.id
    where request_id = p_request and invitee_id = v_me.id and status = 'accepted';
  get diagnostics v_m = row_count;
  if v_n + v_m = 0 then perform rbr_private.fail('Pendaftaran Anda tidak ditemukan.'); end if;
  perform rbr_private.audit('request', p_request, 'sawah_pembantu_dipilih', null,
    jsonb_build_object('warga', v_me.full_name, 'sawah', v_f.label, 'luas_m2', v_f.area_m2));
end $$;
revoke all on function public.rbr_set_helper_field(uuid,uuid) from public, anon;
grant execute on function public.rbr_set_helper_field(uuid,uuid) to authenticated;
