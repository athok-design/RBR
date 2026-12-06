-- =====================================================================
-- 0029: Ganti rugi (bila tidak bisa membalas) ditetapkan Admin per jenis pekerjaan.
-- * Peserta balasan yang MENOLAK jadwal tidak minta ganti tanggal:
--   ia langsung dikenai ganti rugi sesuai nominal Admin, keluar dari
--   kegiatan, dan pemohon memilih pengganti dari pendaftar.
-- * Pengutang juga bisa memilih "bayar ganti rugi" dari halaman kewajiban
--   selama belum menyetujui jadwal balasan.
-- * Tarif selisih sawah TETAP berlaku (terpisah dari ganti rugi).
-- * Uang pengganti hasil kesepakatan berdua dihapus (diganti nominal Admin).
-- =====================================================================

alter table public.work_types add column if not exists compensation numeric not null default 0;
alter table public.work_types drop constraint if exists work_types_compensation_check;
alter table public.work_types add constraint work_types_compensation_check check (compensation >= 0);

-- ---------- Admin: simpan jenis pekerjaan + jumlah orang + ganti rugi ----------
drop function if exists public.rbr_save_work_type(uuid, text, boolean, int);
create or replace function public.rbr_save_work_type(p_id uuid, p_name text, p_active boolean default true,
  p_workers int default null, p_compensation numeric default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_id uuid := p_id; v_name text := trim(p_name);
begin
  if v_me.role <> 'admin_rt' then perform rbr_private.fail('Hanya Admin yang dapat mengatur jenis pekerjaan.'); end if;
  if char_length(coalesce(v_name,'')) < 2 or char_length(v_name) > 60 then perform rbr_private.fail('Nama pekerjaan 2–60 karakter.'); end if;
  if p_workers is not null and (p_workers < 1 or p_workers > 50) then perform rbr_private.fail('Jumlah orang 1–50.'); end if;
  if p_compensation is not null and p_compensation < 0 then perform rbr_private.fail('Ganti rugi tidak boleh negatif.'); end if;
  if exists (select 1 from public.work_types where village_id = v_me.village_id and lower(name) = lower(v_name)
             and id is distinct from v_id) then
    perform rbr_private.fail('Jenis pekerjaan dengan nama ini sudah ada.');
  end if;
  if v_id is null then
    if p_workers is null then perform rbr_private.fail('Isi jumlah orang yang dibutuhkan.'); end if;
    if p_compensation is null then perform rbr_private.fail('Isi nominal ganti rugi.'); end if;
    insert into public.work_types (village_id, name, workers, compensation, created_by)
    values (v_me.village_id, v_name, p_workers, round(p_compensation), v_me.id) returning id into v_id;
    perform rbr_private.audit('work_type', v_id, 'pekerjaan_ditambahkan', v_name,
      jsonb_build_object('orang', p_workers, 'ganti_rugi', round(p_compensation)));
  else
    update public.work_types set name = v_name, is_active = coalesce(p_active, is_active),
      workers = coalesce(p_workers, workers), compensation = coalesce(round(p_compensation), compensation)
      where id = v_id and village_id = v_me.village_id;
    if not found then perform rbr_private.fail('Jenis pekerjaan tidak ditemukan.'); end if;
    if p_workers is not null then
      update public.requests r set capacity = p_workers
        where r.work_type_id = v_id and r.status in ('draft','open')
          and not exists (select 1 from public.activities a where a.request_id = r.id);
    end if;
    perform rbr_private.audit('work_type', v_id, case when p_active then 'pekerjaan_diubah' else 'pekerjaan_dinonaktifkan' end, v_name,
      jsonb_strip_nulls(jsonb_build_object('orang', p_workers, 'ganti_rugi', round(p_compensation))));
  end if;
  return v_id;
end $$;
revoke execute on function public.rbr_save_work_type(uuid, text, boolean, int, numeric) from public, anon;
grant execute on function public.rbr_save_work_type(uuid, text, boolean, int, numeric) to authenticated;

-- Nominal ganti rugi untuk sebuah utang balasan:
-- jenis pekerjaan permintaan penerima (bila sudah tertaut), selain itu jenis pekerjaan asal.
create or replace function rbr_private.compensation_amount(p_ob uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select w.compensation from public.obligations o join public.requests r on r.id = o.return_request_id
       join public.work_types w on w.id = r.work_type_id where o.id = p_ob),
    (select w.compensation from public.obligations o join public.activities a on a.id = o.activity_id
       join public.requests r on r.id = a.request_id join public.work_types w on w.id = r.work_type_id where o.id = p_ob),
    0)
$$;

-- Jalankan ganti rugi: keluarkan pengutang dari permintaan penerima, catat nominal Admin.
create or replace function rbr_private.start_compensation(p_ob uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_o public.obligations; v_amount numeric; v_act public.activities;
begin
  select * into v_o from public.obligations where id = p_ob for update;
  v_amount := rbr_private.compensation_amount(p_ob);
  if v_o.return_request_id is not null then
    select * into v_act from public.activities where request_id = v_o.return_request_id and status <> 'cancelled';
    if v_act.id is not null then
      delete from public.participants where activity_id = v_act.id and user_id = v_o.obligor_id;
      perform rbr_private.audit('activity', v_act.id, 'peserta_balasan_ganti_rugi', p_note,
        jsonb_build_object('warga', (select full_name from public.profiles where id = v_o.obligor_id), 'nominal', v_amount));
    end if;
    perform rbr_private.unlink_return(p_ob);
  end if;
  insert into public.compensation_agreements (obligation_id, amount, note, proposed_by, obligor_agreed_at, recipient_agreed_at, status)
  values (p_ob, v_amount, coalesce(nullif(trim(p_note),''), 'Tidak bisa membalas — ganti rugi sesuai ketentuan Admin'),
          v_o.obligor_id, now(), now(), 'awaiting_recipient_confirmation');
  update public.obligations set status = 'awaiting_recipient_confirmation' where id = p_ob;
  perform rbr_private.audit('obligation', p_ob, 'ganti_rugi_ditetapkan', p_note, jsonb_build_object('nominal', v_amount));
end $$;

-- Pengutang memilih bayar ganti rugi dari halaman kewajiban
create or replace function public.rbr_obligation_pay_compensation(p_ob uuid, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_o public.obligations := rbr_private.lock_obligation_as_party(p_ob);
begin
  if v_o.obligor_id <> v_me.id then perform rbr_private.fail('Hanya warga yang berutang balasan yang dapat memilih ganti rugi.'); end if;
  if v_o.status <> 'awaiting_schedule' then perform rbr_private.fail('Ganti rugi tidak dapat dipilih pada status ini.'); end if;
  if v_o.return_request_id is not null and exists (
       select 1 from public.activities a join public.participants p on p.activity_id = a.id
       where a.request_id = v_o.return_request_id and p.user_id = v_o.obligor_id
         and (a.status <> 'awaiting_participant_consent' or p.consent = 'agreed')) then
    perform rbr_private.fail('Anda sudah menyetujui jadwal balasan. Hubungi penerima atau buat laporan bila berhalangan.');
  end if;
  perform rbr_private.start_compensation(p_ob, p_note);
end $$;
revoke execute on function public.rbr_obligation_pay_compensation(uuid, text) from public, anon;
grant execute on function public.rbr_obligation_pay_compensation(uuid, text) to authenticated;

-- ---------- Persetujuan peserta: peserta balasan yang menolak = ganti rugi ----------
create or replace function public.rbr_participant_consent(p_activity uuid, p_agree boolean, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_a public.activities; v_debt uuid;
begin
  select * into v_a from public.activities where id = p_activity for update;
  if not exists (select 1 from public.participants where activity_id = p_activity and user_id = v_me.id) then
    perform rbr_private.fail('Anda bukan peserta kegiatan ini.');
  end if;
  if v_a.status <> 'awaiting_participant_consent' or v_a.requester_confirmed_at is null then
    perform rbr_private.fail('Rincian kegiatan sedang tidak menunggu persetujuan peserta.');
  end if;

  select obligation_id into v_debt from public.applications
    where request_id = v_a.request_id and applicant_id = v_me.id and obligation_id is not null;
  if not p_agree and v_debt is not null then
    -- Peserta balasan menolak: tidak ada ganti tanggal, langsung ganti rugi
    perform rbr_private.audit('activity', p_activity, 'peserta_menolak', p_note,
      jsonb_build_object('warga', v_me.full_name, 'versi', v_a.version, 'ganti_rugi', true));
    perform rbr_private.start_compensation(v_debt, p_note);
    return;
  end if;

  if not p_agree and coalesce(trim(p_note),'') = '' then
    perform rbr_private.fail('Tuliskan alasan singkat agar pemohon dapat menyesuaikan.');
  end if;
  update public.participants set consent = case when p_agree then 'agreed' else 'rejected' end,
    consent_note = nullif(trim(p_note),''), responded_at = now()
  where activity_id = p_activity and user_id = v_me.id;
  perform rbr_private.audit('activity', p_activity, case when p_agree then 'peserta_setuju' else 'peserta_menolak' end,
    p_note, jsonb_build_object('warga', v_me.full_name, 'versi', v_a.version));

  if not exists (select 1 from public.participants where activity_id = p_activity and consent <> 'agreed')
     and (select count(*) from public.participants where activity_id = p_activity)
         = (select capacity from public.requests where id = v_a.request_id) then
    update public.activities set status = 'scheduled' where id = p_activity;
    update public.requests set status = 'scheduled' where id = v_a.request_id;
    perform rbr_private.audit('activity', p_activity, 'kegiatan_terjadwal');
  end if;
end $$;

-- ---------- Ganti rugi diterima → lanjut tarif selisih ----------
create or replace function public.rbr_compensation_confirm_received(p_comp uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me public.profiles := rbr_private.me(); v_c public.compensation_agreements; v_o public.obligations;
begin
  select * into v_c from public.compensation_agreements where id = p_comp for update;
  v_o := rbr_private.lock_obligation_as_party(v_c.obligation_id);
  if v_o.recipient_id <> v_me.id then perform rbr_private.fail('Hanya penerima yang dapat mengonfirmasi penerimaan.'); end if;
  if v_c.status <> 'awaiting_recipient_confirmation' then perform rbr_private.fail('Ganti rugi ini sudah dikonfirmasi.'); end if;
  update public.compensation_agreements set status = 'received', received_confirmed_at = now() where id = p_comp;
  update public.obligations set status = 'awaiting_payment', closed_via = 'kompensasi' where id = v_o.id;
  perform rbr_private.audit('obligation', v_o.id, 'kompensasi_diterima', null, jsonb_build_object('nominal', v_c.amount));
  perform rbr_private.settle_obligation(v_o.id);
end $$;

create or replace function rbr_private.settle_obligation(p_ob uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_o public.obligations; v_adj public.obligation_adjustments;
begin
  select * into v_o from public.obligations where id = p_ob;
  if v_o.status <> 'awaiting_payment' then return; end if;
  select * into v_adj from public.obligation_adjustments where obligation_id = p_ob and is_current;
  if v_adj.id is null or coalesce(v_adj.amount, 0) = 0 or v_adj.received_at is not null then
    update public.obligations set status = 'fulfilled', closed_via = coalesce(closed_via, 'pekerjaan'), fulfilled_at = now() where id = p_ob;
    perform rbr_private.audit('obligation', p_ob, 'kewajiban_terpenuhi');
  end if;
end $$;

drop function if exists public.rbr_compensation_propose(uuid, numeric, text);
drop function if exists public.rbr_compensation_respond(uuid, boolean);
