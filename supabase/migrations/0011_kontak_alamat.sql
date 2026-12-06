-- Rakyat Bantu Rakyat — 0011 alamat ikut ditampilkan pada kontak (hanya untuk pihak berwenang)
do $$
declare def text;
begin
  select pg_get_functiondef('public.rbr_get_contact(uuid)'::regprocedure) into def;
  execute replace(def, $r$jsonb_build_object('phone', phone, 'address_note', address_note)$r$,
                       $r$jsonb_build_object('phone', phone, 'address', address, 'address_note', address_note)$r$);
end $$;
