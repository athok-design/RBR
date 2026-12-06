-- Rakyat Bantu Rakyat — 0017 Verifikasi sawah disingkat: tombol Verifikasi atau Luas salah.
-- Koreksi luas tidak lagi wajib catatan; riwayat otomatis mencatat luas lama → baru.
do $$
declare def text;
begin
  select pg_get_functiondef('public.rbr_verify_field(uuid,text,text,numeric,text)'::regprocedure) into def;
  def := replace(def, $q$    if coalesce(trim(p_note),'') = '' then perform rbr_private.fail('Tuliskan alasan koreksi luas.'); end if;
$q$, '');
  def := replace(def, $q$jsonb_build_object('luas', p_area, 'satuan', p_unit), p_note);$q$,
    $q$jsonb_build_object('luas', p_area, 'satuan', p_unit),
            coalesce(nullif(trim(p_note),''), format('Luas dikoreksi dari %s %s ke %s %s', v_f.area_value, v_f.area_unit, p_area, p_unit)));$q$);
  execute def;
end $$;
