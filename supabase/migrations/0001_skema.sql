-- =====================================================================
-- Rakyat Bantu Rakyat — 0001 Skema tabel
-- Semua tabel memakai primary key acak (uuid), foreign key, constraint
-- nilai, dan timestamp. RLS diaktifkan di migrasi 0003.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Wilayah ----------
create table public.villages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.rt_units (
  id uuid primary key default gen_random_uuid(),
  village_id uuid not null references public.villages(id) on delete restrict,
  name text not null,                       -- contoh: "RT 01"
  created_at timestamptz not null default now(),
  unique (village_id, name)
);

-- ---------- Profil warga & petugas ----------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(full_name) between 2 and 80),
  phone text check (phone is null or char_length(phone) <= 20),
  address_note text check (address_note is null or char_length(address_note) <= 200),
  village_id uuid not null references public.villages(id),
  rt_id uuid references public.rt_units(id),
  role text not null default 'warga' check (role in ('warga','admin_rt','kepala_desa')),
  status text not null default 'pending' check (status in ('pending','active','inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rt_wajib_kecuali_kades check (role = 'kepala_desa' or rt_id is not null)
);

-- ---------- Permintaan bantuan ----------
create table public.requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id),
  village_id uuid not null references public.villages(id),
  rt_id uuid not null references public.rt_units(id),
  work_type text not null check (work_type in ('olah_lahan','tanam','rawat','panen','lainnya')),
  title text not null check (char_length(title) between 3 and 80),
  description text check (description is null or char_length(description) <= 1000),
  location text check (location is null or char_length(location) <= 200),
  land_area numeric(12,2) check (land_area is null or land_area > 0),
  land_unit text check (land_unit is null or char_length(land_unit) <= 20),
  land_checked_area numeric(12,2) check (land_checked_area is null or land_checked_area > 0),
  land_checked_note text,
  capacity int check (capacity is null or capacity between 1 and 50),
  date_start date,
  date_end date,
  invite_method text not null default 'invite' check (invite_method in ('invite','open')),
  return_agreement text check (return_agreement is null or char_length(return_agreement) <= 300),
  return_terms text check (return_terms is null or char_length(return_terms) <= 300),
  notes text check (notes is null or char_length(notes) <= 500),
  status text not null default 'draft'
    check (status in ('draft','open','invited','selection','scheduled','in_progress','completed','cancelled')),
  cancel_reason text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rentang_tanggal check (date_end is null or date_start is null or date_end >= date_start)
);

create table public.request_invitees (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  invitee_id uuid not null references public.profiles(id),
  status text not null default 'pending' check (status in ('pending','accepted','declined','expired')),
  availability text check (availability is null or char_length(availability) <= 200),
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  unique (request_id, invitee_id)
);

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests(id) on delete cascade,
  applicant_id uuid not null references public.profiles(id),
  availability text check (availability is null or char_length(availability) <= 200),
  note text check (note is null or char_length(note) <= 300),
  status text not null default 'pending' check (status in ('pending','withdrawn')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (request_id, applicant_id)
);

-- ---------- Kegiatan ----------
create table public.activities (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.requests(id) on delete cascade,
  scheduled_at timestamptz not null,
  schedule_note text check (schedule_note is null or char_length(schedule_note) <= 300),
  agreement_summary text,                   -- salinan kesepakatan balasan saat diajukan
  version int not null default 1,           -- naik setiap rincian diubah (persetujuan ulang)
  status text not null default 'awaiting_participant_consent'
    check (status in ('awaiting_participant_consent','awaiting_rt_review','scheduled','in_progress',
                      'awaiting_completion_confirmation','completed','cancelled')),
  requester_confirmed_at timestamptz,       -- pemohon menyetujui rincian sebelum kegiatan
  rt_reviewed_by uuid references public.profiles(id),
  rt_reviewed_at timestamptz,
  rt_review_note text,
  requester_done_at timestamptz,            -- pemohon: kegiatan sudah terlaksana
  rt_done_by uuid references public.profiles(id),
  rt_done_at timestamptz,                   -- Admin RT: kegiatan sudah terlaksana
  cancel_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.participants (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activities(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  consent text not null default 'pending' check (consent in ('pending','agreed','rejected')),
  consent_note text,
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  unique (activity_id, user_id)
);

-- ---------- Kewajiban balasan ----------
create table public.obligations (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references public.activities(id),
  obligor_id uuid not null references public.profiles(id),    -- yang wajib membalas (pemohon)
  recipient_id uuid not null references public.profiles(id),  -- yang menerima balasan (peserta)
  work_summary text not null,
  terms text,
  scheduled_at timestamptz,
  schedule_note text,
  proposed_by uuid references public.profiles(id),            -- usulan jadwal menunggu persetujuan
  status text not null default 'awaiting_schedule'
    check (status in ('recorded','awaiting_schedule','scheduled','in_progress','awaiting_confirmation',
                      'compensation_proposed','awaiting_party_consent','awaiting_recipient_confirmation','fulfilled')),
  closed_via text check (closed_via in ('pekerjaan','kompensasi')),
  done_marked_at timestamptz,
  fulfilled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (activity_id, recipient_id),
  check (obligor_id <> recipient_id)
);

-- Kompensasi uang: hanya catatan kesepakatan. Tidak menyimpan instrumen pembayaran.
create table public.compensation_agreements (
  id uuid primary key default gen_random_uuid(),
  obligation_id uuid not null references public.obligations(id) on delete cascade,
  amount numeric(14,0) not null check (amount > 0),
  currency text not null default 'IDR' check (currency = 'IDR'),
  note text check (note is null or char_length(note) <= 300),
  proposed_by uuid not null references public.profiles(id),
  obligor_agreed_at timestamptz,
  recipient_agreed_at timestamptz,
  received_confirmed_at timestamptz,
  status text not null default 'awaiting_party_consent'
    check (status in ('awaiting_party_consent','awaiting_recipient_confirmation','received','rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- Laporan & mediasi ----------
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id),
  village_id uuid not null references public.villages(id),
  rt_id uuid not null references public.rt_units(id),         -- RT yang menangani (RT kegiatan)
  request_id uuid references public.requests(id),
  activity_id uuid references public.activities(id),
  obligation_id uuid references public.obligations(id),
  category text not null check (category in ('luas','sakit','menolak_kewajiban','lainnya')),
  description text not null check (char_length(description) between 10 and 2000),
  status text not null default 'submitted'
    check (status in ('submitted','under_rt_review','awaiting_clarification','mediation_rt','resolved_rt',
                      'escalated_to_village','mediation_village','resolved_village','closed_unresolved')),
  escalated_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (request_id is not null or activity_id is not null or obligation_id is not null)
);

create table public.report_attachments (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  storage_path text not null unique,        -- <report_id>/<uuid>.<ext>, tanpa data pribadi
  mime_type text not null,
  size_bytes int not null check (size_bytes > 0 and size_bytes <= 5242880),
  uploaded_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

-- Tanggapan pihak terkait (klarifikasi dari warga)
create table public.report_comments (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  author_id uuid not null references public.profiles(id),
  body text not null check (char_length(body) between 2 and 1000),
  created_at timestamptz not null default now()
);

-- Catatan pemeriksaan/mediasi petugas: tidak dapat diedit; koreksi = entri baru
create table public.mediation_entries (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  level text not null check (level in ('rt','desa')),
  officer_id uuid not null references public.profiles(id),
  entry_type text not null
    check (entry_type in ('pemeriksaan','klarifikasi','mediasi','catatan','hasil','eskalasi','koreksi','penutupan')),
  note text not null check (char_length(note) between 2 and 2000),
  outcome text,
  shared_with_parties boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- Jejak audit / garis waktu ----------
create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id),
  object_type text not null check (object_type in ('profile','request','activity','obligation','compensation','report')),
  object_id uuid not null,
  action text not null,
  note text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------- Indeks ----------
create index on public.profiles (village_id, rt_id);
create index on public.profiles (status);
create index on public.requests (requester_id);
create index on public.requests (village_id, status);
create index on public.requests (rt_id, status);
create index on public.request_invitees (invitee_id);
create index on public.applications (applicant_id);
create index on public.activities (status);
create index on public.activities (scheduled_at);
create index on public.participants (user_id);
create index on public.obligations (obligor_id);
create index on public.obligations (recipient_id);
create index on public.obligations (status);
create index on public.compensation_agreements (obligation_id);
create index on public.reports (reporter_id);
create index on public.reports (rt_id, status);
create index on public.reports (village_id, escalated_at);
create index on public.reports (request_id);
create index on public.reports (activity_id);
create index on public.reports (obligation_id);
create index on public.report_attachments (report_id);
create index on public.report_comments (report_id);
create index on public.mediation_entries (report_id);
create index on public.audit_events (object_type, object_id, created_at);

-- updated_at otomatis
create or replace function public.rbr_touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create trigger t_profiles_upd before update on public.profiles for each row execute function public.rbr_touch_updated_at();
create trigger t_requests_upd before update on public.requests for each row execute function public.rbr_touch_updated_at();
create trigger t_applications_upd before update on public.applications for each row execute function public.rbr_touch_updated_at();
create trigger t_activities_upd before update on public.activities for each row execute function public.rbr_touch_updated_at();
create trigger t_obligations_upd before update on public.obligations for each row execute function public.rbr_touch_updated_at();
create trigger t_comp_upd before update on public.compensation_agreements for each row execute function public.rbr_touch_updated_at();
create trigger t_reports_upd before update on public.reports for each row execute function public.rbr_touch_updated_at();
