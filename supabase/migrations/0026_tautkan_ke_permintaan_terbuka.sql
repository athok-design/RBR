-- 0026: Saat utang balasan baru tercatat dan si penerima SUDAH punya permintaan
-- terbuka (belum dijadwalkan), utang itu langsung ditautkan ke permintaan tersebut.
do $$
declare def text;
begin
  select pg_get_functiondef('public.rbr_confirm_done(uuid,text)'::regprocedure) into def;
  def := replace(def,
    $q$      perform rbr_private.auto_adjustment(v_ob, v_me.id);
    end if;$q$,
    $q$      perform rbr_private.auto_adjustment(v_ob, v_me.id);
      -- Bila penerima sudah punya permintaan terbuka yang belum dijadwalkan, langsung tautkan
      perform rbr_private.link_returns(rq.id) from public.requests rq
        where rq.requester_id = v_p.user_id and rq.status = 'open'
          and not exists (select 1 from public.activities ac where ac.request_id = rq.id)
          and (select count(*) from public.applications ap where ap.request_id = rq.id and ap.obligation_id is not null) < rq.capacity;
    end if;$q$);
  if position('Bila penerima sudah punya' in def) = 0 then raise exception 'rbr_confirm_done tidak berubah'; end if;
  execute def;
end $$;
