-- Launch readiness verifies sensitive tables have RLS and no direct API
-- grants, while the tracking-click table is protected by deny-all RLS.
DO $$
DECLARE v_definition text; v_marker text := ' select bool_and((x->>''ok'')::boolean) into v_all_green from jsonb_array_elements(v_checks) x;';
 v_insert text := $insert$
 v_checks:=v_checks||jsonb_build_array(
 jsonb_build_object('key','sensitive_rls_table_privileges','label','Sensitive tables deny direct API access and rely on restrictive RLS','ok',
 not exists(select 1 from (values
 ('adbridge_private','campaign_postback_secrets'),
 ('private','creator_platform_credentials'),
 ('private','creator_withdrawal_payment_evidence'),
 ('private','publisher_tracking_key_audit'),
 ('public','adbridge_paystack_refund_attempts'),
 ('public','adbridge_service_secrets'),
 ('public','campaign_stop_fee_policy'),
 ('public','creator_payout_methods'),
 ('public','creator_withdrawal_events'),
 ('public','platform_payout_settings'),
 ('public','publisher_tracking_secrets')
 ) s(schema_name,table_name)
 join pg_class c on c.oid=to_regclass(format('%I.%I',s.schema_name,s.table_name))
 where not c.relrowsecurity
   or has_table_privilege('anon',c.oid,'select')
   or has_table_privilege('authenticated',c.oid,'select')
   or has_table_privilege('anon',c.oid,'insert')
   or has_table_privilege('authenticated',c.oid,'insert')
   or has_table_privilege('anon',c.oid,'update')
   or has_table_privilege('authenticated',c.oid,'update')
 )
 and (select relrowsecurity from pg_class where oid=to_regclass('public.tracking_clicks'))
 and not exists(select 1 from pg_policies where schemaname='public' and tablename='tracking_clicks'),
 'detail','Sensitive secrets, payout evidence and ledger tables are not directly accessible; tracking click RLS is deny-all for direct reads'));
$insert$;
BEGIN
 v_definition:=pg_get_functiondef('public.admin_launch_readiness()'::regprocedure);
 IF position(v_marker in v_definition)=0 THEN RAISE EXCEPTION 'readiness marker not found'; END IF;
 v_definition:=replace(v_definition,v_marker,v_insert||v_marker);
 EXECUTE v_definition;
END $$;
