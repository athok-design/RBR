-- 0038: (2) tarif selisih per jenis pekerjaan, (1) sawah wajib verifikasi Admin sebelum dipakai,
--        (7) satu warga hanya satu bidang sawah aktif.
-- Catatan: diterapkan langsung ke proyek Supabase; file ini untuk riwayat/redeploy (idempoten).

alter table public.work_types add column if not exists rate_amount numeric;
alter table public.work_types add column if not exists rate_unit text not null default 'ha';
do $do$ begin
  if not exists (select 1 from pg_constraint where conname = 'work_types_rate_unit_check') then
    alter table public.work_types add constraint work_types_rate_unit_check check (rate_unit in ('ha','m²'));
  end if;
end $do$;

update public.work_types w
set rate_amount = ar.amount, rate_unit = ar.unit
from public.adjustment_rates ar
where ar.village_id = w.village_id and ar.is_active and w.rate_amount is null;

alter table public.obligation_adjustments alter column rate_id drop not null;

create or replace function rbr_private.adjustment_calc(p_ob uuid)
 returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare v_o public.obligations; v_wt public.work_types; v_wt_id uuid; v_diff numeric; v_unit_m2 numeric;
  v_amount numeric; v_payer uuid; v_payee uuid; v_src numeric; v_ret numeric; v_obn text; v_ren text; v_sf text; v_rf text;
begin
  select o.* into v_o from public.obligations o where o.id = p_ob;
  select r.work_type_id into v_wt_id from public.activities a join public.requests r on r.id = a.request_id where a.id = v_o.activity_id;
  select * into v_wt from public.work_types where id = v_wt_id;
  select full_name into v_obn from public.profiles where id = v_o.obligor_id;
  select full_name into v_ren from public.profiles where id = v_o.recipient_id;
  select label into v_sf from public.farm_fields where id = v_o.source_field_id;
  select label into v_rf from public.farm_fields where id = v_o.return_field_id;
  v_src := v_o.source_land_m2; v_ret := v_o.return_land_m2;

  if v_src is null then return jsonb_build_object('siap', false, 'alasan', 'Sawah pemohon belum tercatat.'); end if;
  if v_ret is null then return jsonb_build_object('siap', false, 'alasan', 'Sawah pembantu belum dipilih.'); end if;
  if v_wt.id is null or v_wt.rate_amount is null then
    return jsonb_build_object('siap', false, 'alasan', 'Admin belum mengatur tarif selisih untuk jenis pekerjaan ini.');
  end if;

  v_diff := abs(v_src - v_ret);
  v_unit_m2 := case v_wt.rate_unit when 'ha' then 10000 when 'are' then 100 else 1 end;
  v_amount := round(v_diff / v_unit_m2 * v_wt.rate_amount);
  if v_src > v_ret then v_payer := v_o.obligor_id; v_payee := v_o.recipient_id;
  elsif v_ret > v_src then v_payer := v_o.recipient_id; v_payee := v_o.obligor_id; end if;

  return jsonb_build_object(
    'siap', true,
    'source_land_m2', v_src, 'return_land_m2', v_ret, 'diff_m2', v_diff,
    'source_participants', v_o.source_participants,
    'rate_id', null, 'rate_amount', v_wt.rate_amount, 'rate_unit', v_wt.rate_unit,
    'amount', v_amount, 'payer_id', v_payer, 'payee_id', v_payee,
    'payer_name', case when v_payer = v_o.obligor_id then v_obn when v_payer = v_o.recipient_id then v_ren end,
    'payee_name', case when v_payee = v_o.obligor_id then v_obn when v_payee = v_o.recipient_id then v_ren end,
    'basis', format('Pekerjaan %s. Sawah %s (%s) %s m2; sawah %s (%s) %s m2. Selisih %s m2 x Rp%s per %s. Sawah lebih luas membayar ke sawah lebih sempit.',
      v_wt.name, v_obn, coalesce(v_sf,'-'), v_src, v_ren, coalesce(v_rf,'-'), v_ret, v_diff, v_wt.rate_amount, v_wt.rate_unit)
  );
end $function$;

drop function if exists public.rbr_save_work_type(uuid,text,boolean,integer,numeric);
create or replace function public.rbr_save_work_type(p_id uuid, p_name text, p_active boolean default true,
  p_workers integer default null, p_compensation numeric default null,
  p_rate_amount numeric default null, p_rate_unit text default 'ha')
 returns uuid language plpgsql security definer set search_path to '' as $function$
declare v_me public.profiles := rbr_private.me(); v_id uuid := p_id; v_name text := trim(p_name);
begin
  if v_me.role <> 'admin_rt' then perform rbr_private.fail('Hanya Admin yang dapat mengatur jenis pekerjaan.'); end if;
  if char_length(coalesce(v_name,'')) < 2 or char_length(v_name) > 60 then perform rbr_private.fail('Nama pekerjaan 2-60 karakter.'); end if;
  if p_workers is not null and (p_workers < 1 or p_workers > 50) then perform rbr_private.fail('Jumlah orang 1-50.'); end if;
  if p_compensation is not null and p_compensation < 0 then perform rbr_private.fail('Ganti rugi tidak boleh negatif.'); end if;
  if p_rate_amount is not null and p_rate_amount < 0 then perform rbr_private.fail('Tarif selisih tidak boleh negatif.'); end if;
  if p_rate_unit is not null and p_rate_unit not in ('ha','m²') then perform rbr_private.fail('Satuan tarif selisih: per ha atau per m2.'); end if;
  if exists (select 1 from public.work_types where village_id = v_me.village_id and lower(name) = lower(v_name) and id is distinct from v_id) then
    perform rbr_private.fail('Jenis pekerjaan dengan nama ini sudah ada.');
  end if;
  if v_id is null then
    if p_workers is null then perform rbr_private.fail('Isi jumlah orang yang dibutuhkan.'); end if;
    if p_compensation is null then perform rbr_private.fail('Isi nominal ganti rugi.'); end if;
    if p_rate_amount is null then perform rbr_private.fail('Isi tarif selisih sawah untuk pekerjaan ini.'); end if;
    insert into public.work_types (village_id, name, workers, compensation, rate_amount, rate_unit, created_by)
    values (v_me.village_id, v_name, p_workers, round(p_compensation), round(p_rate_amount), coalesce(p_rate_unit,'ha'), v_me.id) returning id into v_id;
    perform rbr_private.audit('work_type', v_id, 'pekerjaan_ditambahkan', v_name,
      jsonb_build_object('orang', p_workers, 'ganti_rugi', round(p_compensation), 'tarif_selisih', round(p_rate_amount), 'satuan', p_rate_unit));
  else
    update public.work_types set name = v_name, is_active = coalesce(p_active, is_active),
      workers = coalesce(p_workers, workers), compensation = coalesce(round(p_compensation), compensation),
      rate_amount = coalesce(round(p_rate_amount), rate_amount), rate_unit = coalesce(p_rate_unit, rate_unit)
      where id = v_id and village_id = v_me.village_id;
    if not found then perform rbr_private.fail('Jenis pekerjaan tidak ditemukan.'); end if;
    if p_workers is not null then
      update public.requests r set capacity = p_workers
        where r.work_type_id = v_id and r.status in ('draft','open')
          and not exists (select 1 from public.activities a where a.request_id = r.id);
      perform rbr_private.auto_schedule(r.id) from public.requests r
        where r.work_type_id = v_id and r.status in ('open','selection');
    end if;
    perform rbr_private.audit('work_type', v_id, case when p_active then 'pekerjaan_diubah' else 'pekerjaan_dinonaktifkan' end, v_name,
      jsonb_strip_nulls(jsonb_build_object('orang', p_workers, 'ganti_rugi', round(p_compensation), 'tarif_selisih', round(p_rate_amount))));
  end if;
  return v_id;
end $function$;
grant execute on function public.rbr_save_work_type(uuid,text,boolean,integer,numeric,numeric,text) to authenticated, service_role;

create or replace function public.rbr_save_field(p_id uuid, p_label text, p_rt uuid, p_area numeric, p_unit text, p_location text)
 returns uuid language plpgsql security definer set search_path to '' as $function$
declare v_me public.profiles := rbr_private.me(); v_old public.farm_fields; v_id uuid := p_id;
begin
  if v_me.role <> 'warga' then perform rbr_private.fail('Data sawah dikelola oleh warga pemilik.'); end if;
  if p_area is null or p_area <= 0 then perform rbr_private.fail('Luas sawah harus lebih dari 0.'); end if;
  if p_unit not in ('m²','ha') then perform rbr_private.fail('Pilih satuan luas: m2 atau ha.'); end if;
  if not exists (select 1 from public.rt_units where id = p_rt and village_id = v_me.village_id) then
    perform rbr_private.fail('Pilih dusun, RW, dan RT lokasi sawah.');
  end if;
  if v_id is null then
    if exists (select 1 from public.farm_fields where owner_id = v_me.id and is_active) then
      perform rbr_private.fail('Anda hanya dapat memiliki satu data sawah. Ubah data sawah yang sudah ada.');
    end if;
    insert into public.farm_fields (owner_id, label, rt_id, location_note, area_value, area_unit)
    values (v_me.id, coalesce(nullif(trim(p_label),''), 'Sawah'), p_rt, nullif(trim(p_location),''), p_area, p_unit)
    returning id into v_id;
    insert into public.farm_field_history (field_id, actor_id, action, new_data)
    values (v_id, v_me.id, 'ditambahkan', jsonb_build_object('luas', p_area, 'satuan', p_unit, 'rt_id', p_rt));
    perform rbr_private.audit('field', v_id, 'sawah_ditambahkan');
  else
    select * into v_old from public.farm_fields where id = v_id for update;
    if v_old.id is null or v_old.owner_id <> v_me.id then perform rbr_private.fail('Data sawah tidak ditemukan.'); end if;
    update public.farm_fields set label = coalesce(nullif(trim(p_label),''), label), rt_id = p_rt,
      location_note = nullif(trim(p_location),''), area_value = p_area, area_unit = p_unit,
      status = 'belum_diverifikasi', status_note = null, verified_by = null, verified_at = null
    where id = v_id;
    insert into public.farm_field_history (field_id, actor_id, action, old_data, new_data)
    values (v_id, v_me.id, 'diubah_warga',
            jsonb_build_object('luas', v_old.area_value, 'satuan', v_old.area_unit, 'rt_id', v_old.rt_id, 'status', v_old.status),
            jsonb_build_object('luas', p_area, 'satuan', p_unit, 'rt_id', p_rt));
    perform rbr_private.audit('field', v_id, 'sawah_diubah');
  end if;
  return v_id;
end $function$;

create or replace function public.rbr_apply(p_request uuid, p_availability text, p_field uuid, p_return_date date default null::date)
 returns void language plpgsql security definer set search_path to '' as $function$
declare v_me public.profiles := rbr_private.me(); v_r public.requests; v_f public.farm_fields;
begin
  select * into v_r from public.requests where id = p_request;
  if v_r.id is null or v_r.village_id <> v_me.village_id then perform rbr_private.fail('Permintaan tidak ditemukan.'); end if;
  if v_me.role <> 'warga' or v_r.requester_id = v_me.id then perform rbr_private.fail('Anda tidak dapat mendaftar pada permintaan ini.'); end if;
  if v_r.status not in ('open','selection') then perform rbr_private.fail('Pendaftaran sudah ditutup.'); end if;
  if exists (select 1 from public.applications where request_id = p_request and applicant_id = v_me.id and obligation_id is not null) then
    perform rbr_private.fail('Anda sudah otomatis masuk sebagai peserta balasan di permintaan ini.');
  end if;
  v_f := rbr_private.own_field(p_field);
  if v_f.id is null then perform rbr_private.fail('Pilih sawah Anda yang akan dibantu balik oleh pemohon.'); end if;
  if v_f.status <> 'terverifikasi' then perform rbr_private.fail('Sawah Anda belum diverifikasi Admin. Tunggu verifikasi sebelum mendaftar membantu.'); end if;
  insert into public.applications (request_id, applicant_id, availability, helper_field_id, return_date)
  values (p_request, v_me.id, null, v_f.id, null)
  on conflict (request_id, applicant_id) do update
    set status = 'pending', availability = null, note = null, helper_field_id = excluded.helper_field_id,
        return_date = null, decided_at = null, decision_note = null;
  perform rbr_private.audit('request', p_request, 'pendaftaran_masuk', null,
    jsonb_build_object('warga', v_me.full_name, 'sawah', v_f.label, 'luas_m2', v_f.area_m2));
end $function$;

create or replace function public.rbr_set_helper_field(p_request uuid, p_field uuid, p_return_date date default null::date)
 returns void language plpgsql security definer set search_path to '' as $function$
declare v_me public.profiles := rbr_private.me(); v_f public.farm_fields := rbr_private.own_field(p_field); v_n int := 0;
begin
  if v_f.id is null then perform rbr_private.fail('Pilih sawah Anda yang akan dibantu balik oleh pemohon.'); end if;
  if v_f.status <> 'terverifikasi' then perform rbr_private.fail('Sawah Anda belum diverifikasi Admin.'); end if;
  update public.applications set helper_field_id = v_f.id
    where request_id = p_request and applicant_id = v_me.id and status = 'pending' and obligation_id is null;
  get diagnostics v_n = row_count;
  if v_n = 0 then perform rbr_private.fail('Sawah hanya bisa diubah sebelum pemohon menerima Anda.'); end if;
  perform rbr_private.audit('request', p_request, 'sawah_pembantu_dipilih', null,
    jsonb_build_object('warga', v_me.full_name, 'sawah', v_f.label, 'luas_m2', v_f.area_m2));
end $function$;
