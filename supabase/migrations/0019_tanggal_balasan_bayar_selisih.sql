-- =====================================================================
-- Rakyat Bantu Rakyat — 0019
-- * Pembantu memilih tanggal balasan saat mendaftar/menerima undangan.
--   Pemohon menerima pendaftar = setuju tanggal itu. Kewajiban balasan
--   langsung terjadwal; penerima cukup menekan Konfirmasi.
-- * Permintaan tanpa panjang × lebar: selalu seluruh bidang sawah.
-- * Bayar tarif selisih: penerima uang mengonfirmasi "sudah diterima".
--   Kewajiban selesai bila bantuan balasan dikonfirmasi DAN selisih
--   sudah diterima (atau Rp0).
-- =====================================================================

alter table public.applications add column return_date date;
alter table public.request_invitees add column return_date date;

alter table public.obligation_adjustments add column received_at timestamptz;
alter table public.obligation_adjustments add column received_by uuid references public.profiles(id);

alter table public.obligations drop constraint obligations_status_check;
alter table public.obligations add constraint obligations_status_check check (status in
  ('recorded','awaiting_schedule','scheduled','in_progress','awaiting_confirmation','awaiting_payment',
   'compensation_proposed','awaiting_party_consent','awaiting_recipient_confirmation','fulfilled'));

-- Tanggal balasan harus setelah rentang tanggal permintaan
create or replace function rbr_private.check_return_date(p_r public.requests, p_date date) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_date is null then perform rbr_private.fail('Pilih tanggal kapan pemohon membalas bantuan di sawah Anda.'); end if;
  if p_date <= greatest(coalesce(p_r.date_end, p_r.date_start, rbr_private.today_wib()), rbr_private.today_wib()) then
    perform rbr_private.fail(format('Tanggal balasan harus setelah tanggal kegiatan (setelah %s).',
      to_char(greatest(coalesce(p_r.date_end, p_r.date_start, rbr_private.today_wib()), rbr_private.today_wib()), 'DD-MM-YYYY')));
  end if;
end $$;

-- ---------- Daftar sebagai pembantu: sawah + tanggal balasan ----------
drop function if exists public.rbr_apply(uuid, text, uuid);
create or replace function public.rbr_apply(p_request uuid, p_availability text, p_field uuid, p_return_date date)
returns void language plpgsql security definer set search_path = '' as $$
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
  perform rbr_private.check_return_date(v_r, p_return_date);
  insert into public.applications (request_id, applicant_id, availability, helper_field_id, return_date)
  values (p_request, v_me.id, nullif(trim(p_availability),''), v_f.id, p_return_date)
  on conflict (request_id, applicant_id) do update
    set status = 'pending', availability = excluded.availability, note = null, helper_field_id = excluded.helper_field_id,
        return_date = excluded.return_date, decided_at = null, decision_note = null;
  perform rbr_private.audit('request', p_request, 'pendaftaran_masuk', null,
    jsonb_build_object('warga', v_me.full_name, 'sawah', v_f.label, 'luas_m2', v_f.area_m2, 'tanggal_balasan', p_return_date));
end $$;
revoke all on function public.rbr_apply(uuid,text,uuid,date) from public, anon;
grant execute on function public.rbr_apply(uuid,text,uuid,date) to authenticated;

-- ---------- Terima undangan: sawah + tanggal balasan ----------
drop function if exists public.rbr_respond_invite(uuid, boolean, text, uuid);
create or replace function public.rbr_respond_invite(p_request uuid, p_accept boolean, p_availability text,
  p_field uuid default null, p_return_date date default null)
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
    perform rbr_private.check_return_date(v_r, p_return_date);
  end if;
  update public.request_invitees set status = case when p_accept then 'accepted' else 'declined' end,
    availability = nullif(trim(p_availability),''), helper_field_id = v_f.id,
    return_date = case when p_accept then p_return_date end, responded_at = now()
  where request_id = p_request and invitee_id = v_me.id;
  perform rbr_private.audit('request', p_request, case when p_accept then 'undangan_diterima' else 'undangan_ditolak' end,
    null, jsonb_build_object('warga', v_me.full_name));
end $$;
revoke all on function public.rbr_respond_invite(uuid,boolean,text,uuid,date) from public, anon;
grant execute on function public.rbr_respond_invite(uuid,boolean,text,uuid,date) to authenticated;

-- ---------- Ubah sawah & tanggal balasan (sebelum disetujui pemohon) ----------
drop function if exists public.rbr_set_helper_field(uuid, uuid);
create or replace function public.rbr_set_helper_field(p_request uuid, p_field uuid, p_return_date date) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_f public.farm_fields := rbr_private.own_field(p_field);
  v_r public.requests; v_n int := 0; v_m int := 0;
begin
  select * into v_r from public.requests where id = p_request;
  if v_f.id is null then perform rbr_private.fail('Pilih sawah Anda yang akan dibantu balik oleh pemohon.'); end if;
  perform rbr_private.check_return_date(v_r, p_return_date);
  update public.applications set helper_field_id = v_f.id, return_date = p_return_date
    where request_id = p_request and applicant_id = v_me.id and status = 'pending';
  get diagnostics v_n = row_count;
  update public.request_invitees set helper_field_id = v_f.id, return_date = p_return_date
    where request_id = p_request and invitee_id = v_me.id and status = 'accepted'
      and not exists (select 1 from public.activities a join public.participants p on p.activity_id = a.id
                      where a.request_id = p_request and p.user_id = v_me.id and a.status <> 'cancelled');
  get diagnostics v_m = row_count;
  if v_n + v_m = 0 then perform rbr_private.fail('Sawah dan tanggal hanya bisa diubah sebelum pemohon menyetujui.'); end if;
  perform rbr_private.audit('request', p_request, 'sawah_pembantu_dipilih', null,
    jsonb_build_object('warga', v_me.full_name, 'sawah', v_f.label, 'luas_m2', v_f.area_m2, 'tanggal_balasan', p_return_date));
end $$;
revoke all on function public.rbr_set_helper_field(uuid,uuid,date) from public, anon;
grant execute on function public.rbr_set_helper_field(uuid,uuid,date) to authenticated;

-- Tanggal balasan peserta (dari pendaftaran atau undangan)
create or replace function rbr_private.return_date_of(p_request uuid, p_user uuid) returns date
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select return_date from public.applications where request_id = p_request and applicant_id = p_user),
    (select return_date from public.request_invitees where request_id = p_request and invitee_id = p_user))
$$;

-- ---------- Kegiatan selesai → kewajiban langsung terjadwal di tanggal balasan ----------
create or replace function public.rbr_confirm_done(p_activity uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_a public.activities; v_r public.requests; v_p record; v_ob uuid; v_n int;
  v_src public.farm_fields; v_hf uuid; v_ret numeric; v_date date;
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
    v_date := rbr_private.return_date_of(v_r.id, v_p.user_id);
    v_ob := null;
    insert into public.obligations (activity_id, obligor_id, recipient_id, work_summary, terms, status, scheduled_at,
                                    source_land_m2, source_participants, source_field_id, return_field_id, return_land_m2)
    values (p_activity, v_r.requester_id, v_p.user_id, coalesce(v_r.return_agreement, 'Bantuan balasan'), v_r.return_terms,
            case when v_date is not null then 'scheduled' else 'awaiting_schedule' end,
            case when v_date is not null then (v_date + time '07:00') at time zone 'Asia/Jakarta' end,
            v_src.area_m2, v_n, v_src.id, v_hf, v_ret)
    on conflict do nothing returning id into v_ob;
    if v_ob is not null then
      perform rbr_private.audit('obligation', v_ob, 'kewajiban_tercatat', null,
        jsonb_build_object('asal_kegiatan', p_activity, 'tanggal_balasan', v_date));
      perform rbr_private.auto_adjustment(v_ob, v_me.id);
    end if;
  end loop;
end $$;

-- Jadwal kegiatan harus sebelum tanggal balasan tiap peserta
do $$
declare def text;
begin
  select pg_get_functiondef('public.rbr_propose_schedule(uuid,uuid[],timestamptz,text)'::regprocedure) into def;
  def := replace(def, $q$  end loop;

  if v_a.id is null then$q$, $q$  end loop;

  if exists (select 1 from unnest(p_participants) u
             where rbr_private.return_date_of(p_request, u) <= (p_scheduled_at at time zone 'Asia/Jakarta')::date) then
    perform rbr_private.fail('Tanggal kegiatan harus sebelum tanggal balasan yang dipilih peserta.');
  end if;

  if v_a.id is null then$q$);
  execute def;

  -- Permintaan tanpa panjang × lebar (selalu seluruh bidang sawah)
  select pg_get_functiondef('public.rbr_save_request(uuid,jsonb,boolean,uuid[])'::regprocedure) into def;
  def := replace(def, $q$if v_r.location is null or v_r.land_length_m is null or v_r.land_width_m is null
       or v_r.capacity is null$q$, $q$if v_r.location is null or v_r.capacity is null$q$);
  def := replace(def, 'Lengkapi kolom wajib: lokasi sawah, panjang dan lebar lahan, jumlah tenaga, dan tanggal.',
                      'Lengkapi kolom wajib: bidang sawah, jumlah tenaga, dan tanggal.');
  execute def;
end $$;

-- ---------- Kewajiban selesai: balasan dikonfirmasi + selisih diterima ----------
create or replace function rbr_private.settle_obligation(p_ob uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_o public.obligations; v_adj public.obligation_adjustments;
begin
  select * into v_o from public.obligations where id = p_ob;
  if v_o.status <> 'awaiting_payment' then return; end if;
  select * into v_adj from public.obligation_adjustments where obligation_id = p_ob and is_current;
  if v_adj.id is null or coalesce(v_adj.amount, 0) = 0 or v_adj.received_at is not null then
    update public.obligations set status = 'fulfilled', closed_via = 'pekerjaan', fulfilled_at = now() where id = p_ob;
    perform rbr_private.audit('obligation', p_ob, 'kewajiban_terpenuhi');
  end if;
end $$;

-- Penerima bantuan balasan menekan Konfirmasi (langsung dari status terjadwal)
create or replace function public.rbr_obligation_confirm_done(p_ob uuid, p_ok boolean, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_o public.obligations := rbr_private.lock_obligation_as_party(p_ob);
begin
  if v_o.recipient_id <> v_me.id then perform rbr_private.fail('Hanya penerima bantuan balasan yang dapat mengonfirmasi.'); end if;
  if v_o.status not in ('scheduled','in_progress','awaiting_confirmation') then perform rbr_private.fail('Bantuan balasan belum terjadwal.'); end if;
  if p_ok then
    if (v_o.scheduled_at at time zone 'Asia/Jakarta')::date > rbr_private.today_wib() then
      perform rbr_private.fail('Konfirmasi baru dapat diberikan pada/setelah tanggal balasan.');
    end if;
    update public.obligations set status = 'awaiting_payment', done_marked_at = now() where id = p_ob;
    perform rbr_private.audit('obligation', p_ob, 'balasan_dikonfirmasi', p_note);
    perform rbr_private.settle_obligation(p_ob);
  else
    if coalesce(trim(p_note),'') = '' then perform rbr_private.fail('Tuliskan apa yang belum sesuai.'); end if;
    update public.obligations set status = 'scheduled', done_marked_at = null where id = p_ob;
    perform rbr_private.audit('obligation', p_ob, 'konfirmasi_ditolak', p_note);
  end if;
end $$;

-- Penerima uang selisih mengonfirmasi uang sudah diterima
create or replace function public.rbr_adjustment_received(p_ob uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_adj public.obligation_adjustments;
begin
  select * into v_adj from public.obligation_adjustments where obligation_id = p_ob and is_current for update;
  if v_adj.id is null or coalesce(v_adj.amount, 0) = 0 then perform rbr_private.fail('Tidak ada tarif selisih yang perlu dibayar.'); end if;
  if v_adj.payee_id <> v_me.id then perform rbr_private.fail('Hanya penerima uang selisih yang dapat mengonfirmasi.'); end if;
  if v_adj.received_at is not null then perform rbr_private.fail('Uang selisih sudah dikonfirmasi diterima.'); end if;
  update public.obligation_adjustments set received_at = now(), received_by = v_me.id where id = v_adj.id;
  perform rbr_private.audit('obligation', p_ob, 'selisih_diterima', null, jsonb_build_object('nominal', v_adj.amount));
  perform rbr_private.settle_obligation(p_ob);
end $$;
revoke all on function public.rbr_adjustment_received(uuid) from public, anon;
grant execute on function public.rbr_adjustment_received(uuid) to authenticated;

-- 0019b: pemohon hanya bisa menerima pendaftar yang sudah memilih sawah & tanggal balasan
do $$
declare def text;
begin
  select pg_get_functiondef('public.rbr_decide_application(uuid,boolean,text)'::regprocedure) into def;
  def := replace(def, $q$  if v_r.status not in ('open','selection') then perform rbr_private.fail('Permintaan tidak lagi menerima perubahan peserta.'); end if;$q$,
    $q$  if v_r.status not in ('open','selection') then perform rbr_private.fail('Permintaan tidak lagi menerima perubahan peserta.'); end if;
  if p_accept and (v_a.helper_field_id is null or v_a.return_date is null) then
    perform rbr_private.fail('Pendaftar ini belum memilih sawah dan tanggal balasan. Minta ia melengkapinya dulu.');
  end if;$q$);
  execute def;
end $$;

-- 0019c: nama riwayat "kegiatan terjadwal" (beda dari jadwal balasan disepakati)
do $$
declare def text;
begin
  select pg_get_functiondef('public.rbr_participant_consent(uuid,boolean,text)'::regprocedure) into def;
  def := replace(def, $q$'jadwal_disepakati'$q$, $q$'kegiatan_terjadwal'$q$);
  execute def;
end $$;
update public.audit_events set action = 'kegiatan_terjadwal' where object_type = 'activity' and action = 'jadwal_disepakati';
