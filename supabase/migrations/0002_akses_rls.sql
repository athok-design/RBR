-- =====================================================================
-- Rakyat Bantu Rakyat — 0002 Fungsi akses + Row Level Security
-- Fungsi bantu diletakkan di skema rbr_private (tidak terekspos API).
-- Semua penulisan data penting dilakukan lewat fungsi RPC (0003),
-- sehingga tabel hanya diberi hak SELECT (plus kolom profil tertentu).
-- =====================================================================

create schema if not exists rbr_private;
grant usage on schema rbr_private to authenticated;

-- ---------- Identitas pengguna yang sedang login ----------
create or replace function rbr_private.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select role from public.profiles where id = (select auth.uid()) and status = 'active'
$$;

create or replace function rbr_private.my_village() returns uuid
language sql stable security definer set search_path = '' as $$
  select village_id from public.profiles where id = (select auth.uid()) and status = 'active'
$$;

create or replace function rbr_private.my_rt() returns uuid
language sql stable security definer set search_path = '' as $$
  select rt_id from public.profiles where id = (select auth.uid()) and status = 'active'
$$;

-- ---------- Permintaan ----------
create or replace function rbr_private.can_view_request(p_request uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.requests r
    where r.id = p_request
      and (
        r.requester_id = (select auth.uid())
        or (r.status <> 'draft' and r.village_id = rbr_private.my_village() and (
              (r.invite_method = 'open' and rbr_private.my_role() = 'warga')
              or exists (select 1 from public.request_invitees i where i.request_id = r.id and i.invitee_id = (select auth.uid()))
              or exists (select 1 from public.applications a where a.request_id = r.id and a.applicant_id = (select auth.uid()))
              or (rbr_private.my_role() = 'admin_rt' and r.rt_id = rbr_private.my_rt())
              or (rbr_private.my_role() = 'kepala_desa' and exists (
                    select 1 from public.reports rp
                    left join public.activities ac on ac.id = rp.activity_id
                    left join public.obligations ob on ob.id = rp.obligation_id
                    left join public.activities ac2 on ac2.id = ob.activity_id
                    where rp.escalated_at is not null
                      and (rp.request_id = r.id or ac.request_id = r.id or ac2.request_id = r.id)))
        ))
      )
  )
$$;

-- ---------- Kegiatan ----------
create or replace function rbr_private.is_activity_party(p_activity uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.activities a join public.requests r on r.id = a.request_id
                 where a.id = p_activity and r.requester_id = (select auth.uid()))
      or exists (select 1 from public.participants p where p.activity_id = p_activity and p.user_id = (select auth.uid()))
$$;

create or replace function rbr_private.can_view_activity(p_activity uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select rbr_private.is_activity_party(p_activity)
      or exists (select 1 from public.activities a join public.requests r on r.id = a.request_id
                 where a.id = p_activity and rbr_private.my_role() = 'admin_rt' and r.rt_id = rbr_private.my_rt())
      or exists (select 1 from public.activities a where a.id = p_activity
                 and rbr_private.my_role() = 'kepala_desa' and rbr_private.can_view_request(a.request_id))
$$;

-- ---------- Kewajiban ----------
create or replace function rbr_private.can_view_obligation(p_obligation uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.obligations o
    join public.activities a on a.id = o.activity_id
    join public.requests r on r.id = a.request_id
    where o.id = p_obligation and (
      (select auth.uid()) in (o.obligor_id, o.recipient_id)
      or (rbr_private.my_role() = 'admin_rt' and r.rt_id = rbr_private.my_rt())
      or (rbr_private.my_role() = 'kepala_desa' and exists (
            select 1 from public.reports rp where rp.obligation_id = o.id and rp.escalated_at is not null))
    )
  )
$$;

-- ---------- Laporan ----------
-- Pihak terkait = pelapor + pihak pada catatan yang dilaporkan
create or replace function rbr_private.is_report_party(p_report uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.reports rp
    left join public.obligations o on o.id = rp.obligation_id
    left join public.requests rq on rq.id = rp.request_id
    where rp.id = p_report and (
      rp.reporter_id = (select auth.uid())
      or (select auth.uid()) in (o.obligor_id, o.recipient_id)
      or rq.requester_id = (select auth.uid())
      or (rp.activity_id is not null and rbr_private.is_activity_party(rp.activity_id))
    )
  )
$$;

create or replace function rbr_private.is_report_officer(p_report uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.reports rp where rp.id = p_report and (
      (rbr_private.my_role() = 'admin_rt' and rp.rt_id = rbr_private.my_rt())
      or (rbr_private.my_role() = 'kepala_desa' and rp.village_id = rbr_private.my_village() and rp.escalated_at is not null)
    )
  )
$$;

create or replace function rbr_private.can_view_report(p_report uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select rbr_private.is_report_party(p_report) or rbr_private.is_report_officer(p_report)
$$;

grant execute on all functions in schema rbr_private to authenticated;

-- =====================================================================
-- Hak tabel: cabut semua dari anon/authenticated lalu beri seperlunya
-- =====================================================================
revoke all on all tables in schema public from anon, authenticated;

grant select on public.villages, public.rt_units to anon, authenticated;

-- Profil: kolom kontak (phone, address_note) TIDAK bisa dibaca langsung;
-- dibaca lewat fungsi rbr_get_contact / rbr_my_profile.
grant select (id, full_name, village_id, rt_id, role, status, created_at) on public.profiles to authenticated;
grant update (full_name, phone, address_note) on public.profiles to authenticated;

grant select on public.requests, public.request_invitees, public.applications, public.activities,
  public.participants, public.obligations, public.compensation_agreements, public.reports,
  public.report_attachments, public.report_comments, public.mediation_entries, public.audit_events
  to authenticated;

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.villages enable row level security;
alter table public.rt_units enable row level security;
alter table public.profiles enable row level security;
alter table public.requests enable row level security;
alter table public.request_invitees enable row level security;
alter table public.applications enable row level security;
alter table public.activities enable row level security;
alter table public.participants enable row level security;
alter table public.obligations enable row level security;
alter table public.compensation_agreements enable row level security;
alter table public.reports enable row level security;
alter table public.report_attachments enable row level security;
alter table public.report_comments enable row level security;
alter table public.mediation_entries enable row level security;
alter table public.audit_events enable row level security;

-- Wilayah: dibaca siapa saja (untuk formulir registrasi)
create policy wilayah_baca on public.villages for select to anon, authenticated using (true);
create policy rt_baca on public.rt_units for select to anon, authenticated using (true);

-- Profil: diri sendiri; warga aktif satu desa (kolom minimum); petugas sesuai wilayah
create policy profil_baca on public.profiles for select to authenticated using (
  id = (select auth.uid())
  or (village_id = rbr_private.my_village() and status = 'active')
  or (rbr_private.my_role() = 'admin_rt' and rt_id = rbr_private.my_rt())
);
-- Ubah hanya baris sendiri; kolom yang boleh diubah dibatasi oleh GRANT di atas
create policy profil_ubah_sendiri on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Permintaan
create policy permintaan_baca on public.requests for select to authenticated
  using (rbr_private.can_view_request(id));

-- Undangan: penerima, pemohon, petugas RT
create policy undangan_baca on public.request_invitees for select to authenticated using (
  invitee_id = (select auth.uid())
  or exists (select 1 from public.requests r where r.id = request_id and r.requester_id = (select auth.uid()))
  or exists (select 1 from public.requests r where r.id = request_id
             and rbr_private.my_role() = 'admin_rt' and r.rt_id = rbr_private.my_rt())
);

-- Pendaftaran: pendaftar, pemohon, petugas RT
create policy pendaftaran_baca on public.applications for select to authenticated using (
  applicant_id = (select auth.uid())
  or exists (select 1 from public.requests r where r.id = request_id and r.requester_id = (select auth.uid()))
  or exists (select 1 from public.requests r where r.id = request_id
             and rbr_private.my_role() = 'admin_rt' and r.rt_id = rbr_private.my_rt())
);

create policy kegiatan_baca on public.activities for select to authenticated
  using (rbr_private.can_view_activity(id));
create policy peserta_baca on public.participants for select to authenticated
  using (rbr_private.can_view_activity(activity_id));

create policy kewajiban_baca on public.obligations for select to authenticated
  using (rbr_private.can_view_obligation(id));
create policy kompensasi_baca on public.compensation_agreements for select to authenticated
  using (rbr_private.can_view_obligation(obligation_id));

create policy laporan_baca on public.reports for select to authenticated
  using (rbr_private.can_view_report(id));
create policy lampiran_baca on public.report_attachments for select to authenticated
  using (rbr_private.can_view_report(report_id));
create policy tanggapan_baca on public.report_comments for select to authenticated
  using (rbr_private.can_view_report(report_id));
-- Catatan mediasi: petugas berwenang selalu; pihak terkait hanya entri yang dibagikan
create policy mediasi_baca on public.mediation_entries for select to authenticated using (
  rbr_private.is_report_officer(report_id)
  or (shared_with_parties and rbr_private.is_report_party(report_id))
);

-- Audit: hanya bila objeknya boleh dilihat. Tidak ada policy insert/update/delete.
create policy audit_baca on public.audit_events for select to authenticated using (
  case object_type
    when 'request' then rbr_private.can_view_request(object_id)
    when 'activity' then rbr_private.can_view_activity(object_id)
    when 'obligation' then rbr_private.can_view_obligation(object_id)
    when 'report' then rbr_private.can_view_report(object_id)
    when 'profile' then object_id = (select auth.uid())
    else false
  end
);
