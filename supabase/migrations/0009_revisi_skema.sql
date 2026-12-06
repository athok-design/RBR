-- =====================================================================
-- Rakyat Bantu Rakyat — 0009 Revisi skema: dusun, alamat, data sawah,
-- tarif penyesuaian, penyesuaian kewajiban, status pendaftar, laporan.
-- Tidak menghapus data lama.
-- =====================================================================

-- ---------- Konversi satuan luas ke m² ----------
create or replace function rbr_private.to_m2(p_value numeric, p_unit text) returns numeric
language sql immutable set search_path = '' as $$
  select case lower(coalesce(p_unit, ''))
    when 'm²' then p_value when 'm2' then p_value
    when 'are' then p_value * 100
    when 'ha' then p_value * 10000
    else null end
$$;

-- ---------- Dusun ----------
create table public.hamlets (
  id uuid primary key default gen_random_uuid(),
  village_id uuid not null references public.villages(id),
  name text not null,
  created_at timestamptz not null default now(),
  unique (village_id, name)
);
alter table public.rt_units add column hamlet_id uuid references public.hamlets(id);

insert into public.hamlets (village_id, name) select id, 'Dusun Krajan' from public.villages;
update public.rt_units r set hamlet_id = h.id from public.hamlets h where h.village_id = r.village_id;

-- ---------- Alamat tempat tinggal ----------
alter table public.profiles add column address text check (address is null or char_length(address) <= 200);

-- ---------- Data sawah (bisa lebih dari satu bidang per warga) ----------
create table public.farm_fields (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  label text not null default 'Sawah' check (char_length(label) between 1 and 60),
  rt_id uuid not null references public.rt_units(id),          -- lokasi sawah (dusun mengikuti RT)
  location_note text check (location_note is null or char_length(location_note) <= 200),
  area_value numeric(12,2) not null check (area_value > 0),
  area_unit text not null check (area_unit in ('m²','are','ha')),
  area_m2 numeric(14,2) generated always as (
    case area_unit when 'm²' then area_value when 'are' then area_value * 100 else area_value * 10000 end
  ) stored,
  status text not null default 'belum_diverifikasi'
    check (status in ('belum_diverifikasi','dalam_pemeriksaan','terverifikasi')),
  status_note text,
  verified_by uuid references public.profiles(id),
  verified_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.farm_fields (owner_id);
create index on public.farm_fields (rt_id, status);
create trigger t_fields_upd before update on public.farm_fields for each row execute function public.rbr_touch_updated_at();

-- Riwayat perubahan data sawah (tidak dapat diubah/dihapus pengguna)
create table public.farm_field_history (
  id uuid primary key default gen_random_uuid(),
  field_id uuid not null references public.farm_fields(id) on delete cascade,
  actor_id uuid references public.profiles(id),
  action text not null,
  old_data jsonb,
  new_data jsonb,
  note text,
  created_at timestamptz not null default now()
);
create index on public.farm_field_history (field_id, created_at);

-- ---------- Permintaan: panjang × lebar lahan yang dikerjakan ----------
alter table public.requests
  add column land_length_m numeric(10,2) check (land_length_m is null or land_length_m > 0),
  add column land_width_m numeric(10,2) check (land_width_m is null or land_width_m > 0),
  add column field_id uuid references public.farm_fields(id),
  add column land_m2 numeric(14,2) generated always as (
    coalesce(land_length_m * land_width_m,
      case lower(coalesce(land_unit,'')) when 'm²' then land_area when 'm2' then land_area
        when 'are' then land_area * 100 when 'ha' then land_area * 10000 end)
  ) stored;

-- ---------- Pendaftar dapat diterima / ditolak pemohon ----------
alter table public.applications drop constraint applications_status_check;
alter table public.applications add constraint applications_status_check
  check (status in ('pending','accepted','rejected','withdrawn'));
alter table public.applications add column decided_at timestamptz, add column decision_note text;

-- ---------- Kewajiban: luas sumber & luas lahan balasan ----------
alter table public.obligations
  add column source_land_m2 numeric(14,2),            -- bagian luas yang dikerjakan peserta di lahan pemohon
  add column source_participants int,
  add column return_length_m numeric(10,2) check (return_length_m is null or return_length_m > 0),
  add column return_width_m numeric(10,2) check (return_width_m is null or return_width_m > 0),
  add column return_land_m2 numeric(14,2) generated always as (return_length_m * return_width_m) stored;

-- ---------- Tarif acuan penyesuaian (ditetapkan Admin) ----------
create table public.adjustment_rates (
  id uuid primary key default gen_random_uuid(),
  village_id uuid not null references public.villages(id),
  amount numeric(14,0) not null check (amount > 0),
  unit text not null check (unit in ('ha','are','m²')),
  note text check (note is null or char_length(note) <= 300),
  is_active boolean not null default false,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  activated_at timestamptz,
  deactivated_at timestamptz
);
create unique index one_active_rate_per_village on public.adjustment_rates (village_id) where is_active;

-- ---------- Penyesuaian kewajiban (ditetapkan Admin) ----------
create table public.obligation_adjustments (
  id uuid primary key default gen_random_uuid(),
  obligation_id uuid not null references public.obligations(id) on delete cascade,
  source_land_m2 numeric(14,2) not null,     -- luas dikerjakan peserta di lahan pemohon (bagian per peserta)
  return_land_m2 numeric(14,2) not null,     -- luas dikerjakan pemohon di lahan peserta (balasan)
  diff_m2 numeric(14,2) not null,
  rate_id uuid not null references public.adjustment_rates(id),
  rate_amount numeric(14,0) not null,        -- disalin: perubahan tarif tidak mengubah penetapan lama
  rate_unit text not null,
  amount numeric(14,0) not null check (amount >= 0),
  payer_id uuid references public.profiles(id),
  payee_id uuid references public.profiles(id),
  basis text not null,                       -- penjelasan dasar perhitungan
  note text,
  is_current boolean not null default true,
  correction_reason text,
  set_by uuid not null references public.profiles(id),
  set_at timestamptz not null default now()
);
create unique index one_current_adjustment on public.obligation_adjustments (obligation_id) where is_current;

-- ---------- Laporan: kategori baru & target bidang sawah ----------
alter table public.reports drop constraint reports_category_check;
update public.reports set category = 'luas_sawah' where category = 'luas';
alter table public.reports add constraint reports_category_check
  check (category in ('luas_sawah','data_warga','sakit','menolak_kewajiban','perhitungan','lainnya'));
alter table public.reports add column field_id uuid references public.farm_fields(id);
alter table public.reports drop constraint reports_check;
alter table public.reports add constraint reports_target_check check (
  request_id is not null or activity_id is not null or obligation_id is not null
  or field_id is not null or category in ('data_warga','luas_sawah'));

alter table public.audit_events drop constraint audit_events_object_type_check;
alter table public.audit_events add constraint audit_events_object_type_check
  check (object_type in ('profile','request','activity','obligation','compensation','report','field','rate'));

-- =====================================================================
-- Akses & RLS tabel baru
-- =====================================================================
-- Data sawah seseorang boleh dilihat: pemilik, Admin wilayahnya, dan warga yang
-- sedang/pernah terhubung dalam permintaan, kegiatan, atau kewajiban yang sama.
create or replace function rbr_private.can_view_person_farm(p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_owner = (select auth.uid())
    or exists (select 1 from public.profiles t where t.id = p_owner and rbr_private.manages_rt(t.rt_id))
    or exists (select 1 from public.farm_fields f where f.owner_id = p_owner and rbr_private.manages_rt(f.rt_id))
    or exists (select 1 from public.requests r
               left join public.applications a on a.request_id = r.id
               left join public.request_invitees i on i.request_id = r.id
               where (r.requester_id = (select auth.uid()) and (a.applicant_id = p_owner or i.invitee_id = p_owner))
                  or (r.requester_id = p_owner and r.status <> 'draft' and r.village_id = rbr_private.my_village()))
    or exists (select 1 from public.obligations o
               where (o.obligor_id = (select auth.uid()) and o.recipient_id = p_owner)
                  or (o.recipient_id = (select auth.uid()) and o.obligor_id = p_owner))
$$;

grant execute on function rbr_private.can_view_person_farm(uuid) to authenticated;
grant execute on function rbr_private.to_m2(numeric, text) to authenticated, anon;

revoke all on public.hamlets, public.farm_fields, public.farm_field_history, public.adjustment_rates, public.obligation_adjustments from anon, authenticated;
grant select on public.hamlets to anon, authenticated;
grant select on public.farm_fields, public.farm_field_history, public.obligation_adjustments to authenticated;
grant select on public.adjustment_rates to anon, authenticated;

alter table public.hamlets enable row level security;
alter table public.farm_fields enable row level security;
alter table public.farm_field_history enable row level security;
alter table public.adjustment_rates enable row level security;
alter table public.obligation_adjustments enable row level security;

create policy dusun_baca on public.hamlets for select to anon, authenticated using (true);

create policy sawah_baca on public.farm_fields for select to authenticated
  using (rbr_private.can_view_person_farm(owner_id) or rbr_private.manages_rt(rt_id));

create policy sawah_riwayat_baca on public.farm_field_history for select to authenticated
  using (exists (select 1 from public.farm_fields f where f.id = field_id
                 and (f.owner_id = (select auth.uid()) or rbr_private.manages_rt(f.rt_id))));

-- Tarif ditampilkan transparan (juga di halaman registrasi): tarif aktif untuk umum,
-- riwayat lengkap untuk Admin.
create policy tarif_baca on public.adjustment_rates for select to anon, authenticated
  using (is_active or rbr_private.my_role() in ('admin_rt','kepala_desa'));

create policy penyesuaian_baca on public.obligation_adjustments for select to authenticated
  using (rbr_private.can_view_obligation(obligation_id));
