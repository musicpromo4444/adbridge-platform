-- Boundary tests for the closure-retention schedule and quote contract.
DO $$
BEGIN
  IF private.campaign_cancellation_retention_percent(0) <> 0
     OR private.campaign_cancellation_retention_percent(19.99) <> 0
     OR private.campaign_cancellation_retention_percent(20) <> 30
     OR private.campaign_cancellation_retention_percent(30) <> 40
     OR private.campaign_cancellation_retention_percent(40) <> 50
     OR private.campaign_cancellation_retention_percent(50) <> 70
     OR private.campaign_cancellation_retention_percent(60) <> 80
     OR private.campaign_cancellation_retention_percent(70) <> 90
     OR private.campaign_cancellation_retention_percent(80) <> 100
     OR private.campaign_cancellation_retention_percent(100) <> 100
     OR private.campaign_cancellation_retention_percent(125) <> 100 THEN
    RAISE EXCEPTION 'Campaign closure-retention tier boundary failed';
  END IF;
  IF position('campaign_cancellation_retention_percent' in pg_get_functiondef('public.get_campaign_stop_quote(uuid,text)'::regprocedure)) = 0
     OR position('delivery_percent' in pg_get_functiondef('public.get_campaign_stop_quote(uuid,text)'::regprocedure)) = 0
     OR position('retention_amount' in pg_get_functiondef('public.get_campaign_stop_quote(uuid,text)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'Campaign stop quote does not expose verified delivery and retention data';
  END IF;
END $$;
