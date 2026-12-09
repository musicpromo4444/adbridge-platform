do $migration$
begin
  execute replace(
    pg_get_functiondef('public.admin_review_creator_verification(uuid,text,text)'::regprocedure),
    'role in (''creator'',''publisher'')',
    'role = ''creator'''
  );
end;
$migration$;
