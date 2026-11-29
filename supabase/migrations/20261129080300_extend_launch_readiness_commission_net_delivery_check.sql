-- Require commission snapshot columns and net delivery caps on all payout paths.
DO $$
DECLARE
  v_definition text;
  v_marker text := ' select bool_and((x->>''ok'')::boolean) into v_all_green from jsonb_array_elements(v_checks) x;';
  v_insert text := $insert$
 v_checks:=v_checks||jsonb_build_array(
 jsonb_build_object('key','campaign_commission_net_budget','label','Campaign commission and net delivery budget are enforced','ok',
   exists(select 1 from information_schema.columns where table_schema='public' and table_name='campaigns' and column_name='platform_commission_rate')
   and exists(select 1 from information_schema.columns where table_schema='public' and table_name='campaigns' and column_name='platform_fee_amount')
   and exists(select 1 from information_schema.columns where table_schema='public' and table_name='campaigns' and column_name='net_delivery_budget')
   and position('platform_fee' in pg_get_functiondef('public.confirm_campaign_funding(uuid,text,numeric)'::regprocedure))>0
   and position('net_delivery_budget' in pg_get_functiondef('public.release_cpm_submission_payment(uuid)'::regprocedure))>0
   and position('net_delivery_budget' in pg_get_functiondef('public.record_tracking_click(text,text,text,text,text)'::regprocedure))>0
   and position('net_delivery_budget' in pg_get_functiondef('public.record_cpa_conversion(uuid,text,text,text,numeric)'::regprocedure))>0
   and position('net_delivery_budget' in pg_get_functiondef('public.release_manual_submission_payment(uuid)'::regprocedure))>0
   and position('net_delivery_budget' in pg_get_functiondef('public.settle_verified_publisher_ad_event()'::regprocedure))>0
   and position('net_delivery_budget' in pg_get_functiondef('public.admin_reconcile_campaign_budget(uuid)'::regprocedure))>0,
   'detail','10% commission snapshot and creator payouts are capped at the net delivery budget'));
$insert$;
BEGIN
  v_definition:=pg_get_functiondef('public.admin_launch_readiness()'::regprocedure);
  IF position(v_marker in v_definition)=0 THEN RAISE EXCEPTION 'Launch readiness marker not found'; END IF;
  v_definition:=replace(v_definition,v_marker,v_insert||v_marker);
  EXECUTE v_definition;
END $$;
