do $migration$
begin
  execute replace(
    pg_get_functiondef('public.request_creator_withdrawal(numeric)'::regprocedure),
    'role in (''creator'',''publisher'')',
    'role = ''creator'''
  );

  execute replace(
    pg_get_functiondef('public.get_creator_payout_method()'::regprocedure),
    'v_role not in (''creator'',''publisher'')',
    'v_role <> ''creator'''
  );

  execute replace(
    pg_get_functiondef('public.save_creator_payout_method(text,text,text,text,text,text,text,text,text,text,text)'::regprocedure),
    'v_role not in (''creator'',''publisher'')',
    'v_role <> ''creator'''
  );

  execute replace(
    pg_get_functiondef('public.save_creator_payout_method(text,text,text,text,text,text,text,text,text,text,text,text,text)'::regprocedure),
    'v_role not in (''creator'',''publisher'')',
    'v_role <> ''creator'''
  );

  execute replace(
    pg_get_functiondef('public.submit_creator_verification(text,text,text,text)'::regprocedure),
    'v_role not in (''creator'',''publisher'')',
    'v_role <> ''creator'''
  );
end;
$migration$;
