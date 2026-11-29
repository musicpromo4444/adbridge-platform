-- Commission snapshot and net delivery budget arithmetic.
DO $$
DECLARE
  gross numeric:=1000;
  rate numeric;
  fee numeric;
  net numeric;
BEGIN
  rate:=10; fee:=round(gross*rate/100,2); net:=gross-fee;
  IF fee<>100 OR net<>900 THEN RAISE EXCEPTION '10 percent commission scenario failed'; END IF;
  rate:=0; fee:=round(gross*rate/100,2); net:=gross-fee;
  IF fee<>0 OR net<>1000 THEN RAISE EXCEPTION 'zero commission scenario failed'; END IF;
  rate:=100; fee:=round(gross*rate/100,2); net:=gross-fee;
  IF fee<>1000 OR net<>0 THEN RAISE EXCEPTION '100 percent commission scenario failed'; END IF;

  IF NOT EXISTS(select 1 from information_schema.columns where table_schema='public' and table_name='campaigns' and column_name='net_delivery_budget')
     OR NOT EXISTS(select 1 from information_schema.columns where table_schema='public' and table_name='campaigns' and column_name='platform_fee_amount')
     OR NOT EXISTS(select 1 from information_schema.columns where table_schema='public' and table_name='campaigns' and column_name='platform_commission_rate') THEN
    RAISE EXCEPTION 'Campaign commission snapshot columns are missing';
  END IF;
  IF position('net_delivery_budget' in pg_get_functiondef('public.release_cpm_submission_payment(uuid)'::regprocedure))=0
     OR position('net_delivery_budget' in pg_get_functiondef('public.record_tracking_click(text,text,text,text,text)'::regprocedure))=0
     OR position('net_delivery_budget' in pg_get_functiondef('public.record_cpa_conversion(uuid,text,text,text,numeric)'::regprocedure))=0
     OR position('net_delivery_budget' in pg_get_functiondef('public.release_manual_submission_payment(uuid)'::regprocedure))=0
     OR position('net_delivery_budget' in pg_get_functiondef('public.settle_verified_publisher_ad_event()'::regprocedure))=0
     OR position('net_delivery_budget' in pg_get_functiondef('public.admin_reconcile_campaign_budget(uuid)'::regprocedure))=0 THEN
    RAISE EXCEPTION 'A creator payout or budget reconciliation RPC is not capped at net delivery';
  END IF;
END $$;
