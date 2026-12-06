-- Rakyat Bantu Rakyat — 0005 kunci search_path fungsi bantu (saran Supabase advisor)
alter function rbr_private.fail(text) set search_path = '';
alter function rbr_private.today_wib() set search_path = '';
