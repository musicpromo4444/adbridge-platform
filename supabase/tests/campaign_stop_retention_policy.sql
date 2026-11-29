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

-- Commission and creator-payout accounting scenarios. Platform commission is
-- already retained, but it is refundable if it exceeds the policy target.
DO $$
DECLARE
  funded numeric := 100;
  creator_spent numeric;
  platform_fee_spent numeric := 10;
  delivery_pct numeric;
  target_retention numeric;
  target_after_creator numeric;
  commission_refund numeric;
  cash_available numeric;
  additional_fee numeric;
  refund_amount numeric;
  retained_total numeric;
BEGIN
  -- Below 20%: 0% total retention; commission is refunded as well.
  creator_spent := 0; delivery_pct := 19.99;
  target_retention := round(funded*private.campaign_cancellation_retention_percent(delivery_pct)/100,2);
  target_after_creator := greatest(0,target_retention-creator_spent);
  commission_refund := greatest(0,platform_fee_spent-target_after_creator);
  cash_available := funded-creator_spent-platform_fee_spent;
  additional_fee := least(cash_available,greatest(0,target_after_creator-platform_fee_spent));
  refund_amount := greatest(0,cash_available-additional_fee+commission_refund);
  retained_total := creator_spent+platform_fee_spent-commission_refund+additional_fee;
  IF retained_total<>0 OR refund_amount<>100 THEN RAISE EXCEPTION 'Below-20% refund scenario failed'; END IF;

  -- At 20%: retain 30% of original budget, after accounting for commission.
  creator_spent := 0; delivery_pct := 20;
  target_retention := round(funded*private.campaign_cancellation_retention_percent(delivery_pct)/100,2);
  target_after_creator := greatest(0,target_retention-creator_spent);
  commission_refund := greatest(0,platform_fee_spent-target_after_creator);
  cash_available := funded-creator_spent-platform_fee_spent;
  additional_fee := least(cash_available,greatest(0,target_after_creator-platform_fee_spent));
  refund_amount := greatest(0,cash_available-additional_fee+commission_refund);
  retained_total := creator_spent+platform_fee_spent-commission_refund+additional_fee;
  IF retained_total<>30 OR refund_amount<>70 THEN RAISE EXCEPTION '20% retention scenario failed'; END IF;

  -- Existing creator payouts and the platform commission count toward target.
  creator_spent := 25; delivery_pct := 50;
  target_retention := round(funded*private.campaign_cancellation_retention_percent(delivery_pct)/100,2);
  target_after_creator := greatest(0,target_retention-creator_spent);
  commission_refund := greatest(0,platform_fee_spent-target_after_creator);
  cash_available := funded-creator_spent-platform_fee_spent;
  additional_fee := least(cash_available,greatest(0,target_after_creator-platform_fee_spent));
  refund_amount := greatest(0,cash_available-additional_fee+commission_refund);
  retained_total := creator_spent+platform_fee_spent-commission_refund+additional_fee;
  IF retained_total<>70 OR refund_amount<>30 THEN RAISE EXCEPTION '50% retention scenario failed'; END IF;

  -- If already-spent creator payouts exceed a low target, return excess commission.
  creator_spent := 35; delivery_pct := 30;
  target_retention := round(funded*private.campaign_cancellation_retention_percent(delivery_pct)/100,2);
  target_after_creator := greatest(0,target_retention-creator_spent);
  commission_refund := greatest(0,platform_fee_spent-target_after_creator);
  cash_available := funded-creator_spent-platform_fee_spent;
  additional_fee := least(cash_available,greatest(0,target_after_creator-platform_fee_spent));
  refund_amount := greatest(0,cash_available-additional_fee+commission_refund);
  retained_total := creator_spent+platform_fee_spent-commission_refund+additional_fee;
  IF retained_total<>40 OR refund_amount<>60 OR commission_refund<>5 OR additional_fee<>0 THEN RAISE EXCEPTION 'Commission excess refund scenario failed'; END IF;
END $$;
