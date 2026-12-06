-- Rakyat Bantu Rakyat — 0008 Sebutan peran: "Admin RT" -> "Admin", "Kepala Desa" -> "Kades"
-- (kode peran di database tetap: warga, admin_rt, kepala_desa)
do $$
declare f record; def text;
begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('public','rbr_private') and p.prokind = 'f'
             and (pg_get_functiondef(p.oid) like '%Admin RT%' or pg_get_functiondef(p.oid) like '%Kepala Desa%')
  loop
    def := replace(replace(pg_get_functiondef(f.oid), 'Admin RT', 'Admin'), 'Kepala Desa', 'Kades');
    execute def;
  end loop;
end $$;

update public.profiles set full_name = 'Admin' where role = 'admin_rt' and full_name = 'Admin RT';
update public.profiles set full_name = 'Kades' where role = 'kepala_desa' and full_name = 'Harjo (Kepala Desa)';
