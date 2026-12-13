-- 0049 A1: tarif selisih dibebankan SEKALI, saat utang benar-benar dibalas (bukan di kegiatan1).
-- Tarif di-snapshot ke utang saat lahir, sehingga perubahan tarif pekerjaan tidak mengubah utang lama.
-- Diterapkan langsung ke project (apply_migration: a1_selisih_sekali_snapshot). Cloudflare tidak menjalankan migrasi.
alter table public.obligations add column if not exists rate_amount numeric;
alter table public.obligations add column if not exists rate_unit text;
-- rbr_private.adjustment_calc kini memakai tarif snapshot utang (coalesce ke tarif pekerjaan untuk utang lama).
-- rbr_confirm_done: di kegiatan1 men-snapshot rate_amount/rate_unit ke utang baru dan TIDAK membuat selisih;
--   pada cabang balasan-hadir memanggil rbr_private.auto_adjustment(debt) sebelum settle_obligation.
-- (Definisi fungsi lengkap ada di database; lihat catatan perubahan DOKUMENTASI-PERUBAHAN.md.)
