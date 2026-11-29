-- Add live launch checks for anonymous admin RPC access, campaign retention,
-- and public foreign-key index coverage.
DO $$
DECLARE
  v_definition text;
  v_marker text := ' select bool_and((x->>''ok'')::boolean) into v_all_green from jsonb_array_elements(v_checks) x;';
  v_insert text := $insert$
 v_checks:=v_checks||jsonb_build_array(
 jsonb_build_object('key','admin_definer_execute','label','Admin SECURITY DEFINER RPCs deny anonymous execution','ok',not exists(
   select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.prosecdef and p.proname like 'admin_%'
     and (has_function_privilege('anon',p.oid,'EXECUTE') or exists(
       select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) acl
       where acl.grantee=0 and acl.privilege_type='EXECUTE'))),'detail','Admin RPCs require signed-in users and check admin role internally'),
 jsonb_build_object('key','campaign_retention_policy','label','Verified-delivery cancellation retention is installed','ok',to_regprocedure('private.campaign_cancellation_retention_percent(numeric)') is not null and to_regprocedure('public.get_campaign_stop_quote(uuid,text)') is not null and to_regprocedure('public.confirm_campaign_stop(uuid,text)') is not null,'detail','Pause is free and permanent closure uses verified-delivery retention tiers'),
 jsonb_build_object('key','foreign_key_indexes','label','Public foreign-key columns are indexed','ok',not exists(
   select 1 from pg_constraint con join pg_class c on c.oid=con.conrelid join pg_namespace n on n.oid=c.relnamespace
   where con.contype='f' and n.nspname='public'
     and not exists(select 1 from pg_index i where i.indrelid=c.oid and i.indisvalid and i.indisready
       and (select array_agg(k.attnum order by k.ordinality) from unnest(i.indkey) with ordinality k(attnum,ordinality)
            where k.ordinality<=cardinality(con.conkey))=con.conkey)),'detail','Indexes cover foreign-key join/update columns')
 );
$insert$;
BEGIN
  v_definition := pg_get_functiondef('public.admin_launch_readiness()'::regprocedure);
  IF position(v_marker in v_definition)=0 THEN RAISE EXCEPTION 'Launch-readiness function marker not found'; END IF;
  v_definition := replace(v_definition,v_marker,v_insert||v_marker);
  EXECUTE v_definition;
END $$;
