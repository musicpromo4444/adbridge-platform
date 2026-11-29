-- Verify deny-all RLS and privilege hardening of sensitive tables.
DO $$
BEGIN
 IF exists(select 1 from (values
 ('adbridge_private','campaign_postback_secrets'),('private','creator_platform_credentials'),('private','creator_withdrawal_payment_evidence'),('private','publisher_tracking_key_audit'),('public','adbridge_paystack_refund_attempts'),('public','adbridge_service_secrets'),('public','campaign_stop_fee_policy'),('public','creator_payout_methods'),('public','creator_withdrawal_events'),('public','platform_payout_settings'),('public','publisher_tracking_secrets')
 ) s(schema_name,table_name) join pg_class c on c.oid=to_regclass(format('%I.%I',s.schema_name,s.table_name))
 where not c.relrowsecurity or has_table_privilege('anon',c.oid,'select') or has_table_privilege('authenticated',c.oid,'select') or has_table_privilege('anon',c.oid,'insert') or has_table_privilege('authenticated',c.oid,'insert') or has_table_privilege('anon',c.oid,'update') or has_table_privilege('authenticated',c.oid,'update')) then RAISE EXCEPTION 'Sensitive table RLS/grants check failed'; END IF;
 IF not (select relrowsecurity from pg_class where oid=to_regclass('public.tracking_clicks')) OR exists(select 1 from pg_policies where schemaname='public' and tablename='tracking_clicks') THEN RAISE EXCEPTION 'tracking clicks must remain deny-all via RLS'; END IF;
 IF position('sensitive_rls_table_privileges' in pg_get_functiondef('public.admin_launch_readiness()'::regprocedure))=0 THEN RAISE EXCEPTION 'launch readiness missing sensitive table check'; END IF;
END $$;
