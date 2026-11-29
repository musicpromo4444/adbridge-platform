-- Readiness requires the admin review RPC, launch fields and scheduled activation.
DO $$
DECLARE v_definition text; v_old text; v_new text;
BEGIN
 v_definition:=pg_get_functiondef('public.admin_launch_readiness()'::regprocedure);
 v_old:='and position(''net_delivery_budget'' in pg_get_functiondef(''public.admin_reconcile_campaign_budget(uuid)''::regprocedure))>0,
   ''detail'',''10% commission snapshot and creator payouts are capped at the net delivery budget''';
 v_new:='and position(''net_delivery_budget'' in pg_get_functiondef(''public.admin_reconcile_campaign_budget(uuid)''::regprocedure))>0
   and exists(select 1 from information_schema.columns where table_schema=''public'' and table_name=''campaigns'' and column_name=''admin_review_status'')
   and exists(select 1 from information_schema.columns where table_schema=''public'' and table_name=''campaigns'' and column_name=''scheduled_launch_at'')
   and to_regprocedure(''public.admin_review_campaign(uuid,text,text,text)'') is not null
   and to_regprocedure(''private.activate_due_campaigns()'') is not null
   and exists(select 1 from cron.job where jobname=''adbridge-approved-campaign-activation''),
   ''detail'',''Funding commission, net delivery payout cap, admin review and 24-hour activation scheduler are installed''';
 if position(v_old in v_definition)=0 then raise exception 'Readiness review marker not found'; end if;
 v_definition:=replace(v_definition,v_old,v_new);
 execute v_definition;
END $$;
