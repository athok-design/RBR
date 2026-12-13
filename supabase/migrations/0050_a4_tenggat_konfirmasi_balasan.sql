-- 0050 A4: tenggat konfirmasi kehadiran peserta balasan (H-2). Lewat tenggat tanpa jawaban =
-- otomatis "Tidak bisa", kena ganti rugi, slot dibuka kembali. Pembebasan ganti rugi karena
-- tanggal pernah diganti hanya berlaku SEKALI per utang.
-- Diterapkan langsung ke project (apply_migration: a4_tenggat_konfirmasi_balasan).
alter table public.requests add column if not exists rescheduled_at timestamptz;
alter table public.obligations add column if not exists reschedule_exemption_used boolean not null default false;
-- rbr_private.mark_rescheduled() juga mengisi rescheduled_at = now().
-- rbr_private.balasan_decline(p_request,p_user,p_note,p_auto) dipakai bersama oleh
--   rbr_participant_consent (tolak), rbr_balasan_leave, dan rbr_expire_balasan (auto, selalu ganti rugi).
-- rbr_expire_balasan() dipanggil di app/(app)/layout.js setiap halaman app dimuat.
