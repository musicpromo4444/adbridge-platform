do $migration$
begin
  execute replace(
    pg_get_functiondef('private.rotate_publisher_tracking_key(uuid,uuid,text)'::regprocedure),
    'p.role in (''creator'',''publisher'')',
    'p.role = ''creator'''
  );
  execute replace(
    pg_get_functiondef('private.revoke_publisher_tracking_key(uuid,uuid)'::regprocedure),
    'p.role in (''creator'',''publisher'')',
    'p.role = ''creator'''
  );
end;
$migration$;
