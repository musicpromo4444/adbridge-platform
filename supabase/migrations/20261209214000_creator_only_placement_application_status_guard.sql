do $migration$
begin
  execute replace(
    replace(
      pg_get_functiondef('private.guard_publisher_campaign_application_status()'::regprocedure),
      'v_role not in (''creator'',''publisher'')',
      'v_role <> ''creator'''
    ),
    'v_role in (''creator'',''publisher'')',
    'v_role = ''creator'''
  );
end;
$migration$;
