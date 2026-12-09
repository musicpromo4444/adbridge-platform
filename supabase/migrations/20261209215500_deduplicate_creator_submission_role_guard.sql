do $migration$
declare
  v_definition text;
  v_guard text := 'if not exists (select 1 from public.profiles where id = v_user and role = ''creator'') then raise exception ''Creator account required'' using errcode=''42501''; end if;';
begin
  v_definition := pg_get_functiondef('public.submit_creator_campaign_work(uuid,text,text,text,text)'::regprocedure);
  v_definition := replace(v_definition, v_guard || ' ' || v_guard, v_guard);
  execute v_definition;
end;
$migration$;
