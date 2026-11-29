DO $$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
  v_function regprocedure;
BEGIN
  v_function:='public.release_cpm_submission_payment(uuid)'::regprocedure;
  v_definition:=pg_get_functiondef(v_function);
  v_old:='v_budget:=least(coalesce(v_campaign.max_budget,0),coalesce(v_campaign.funded_amount,0));';
  v_new:='v_budget:=greatest(coalesce(v_campaign.net_delivery_budget,0),0);';
  IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'CPM budget marker not found'; END IF;
  EXECUTE replace(v_definition,v_old,v_new);

  v_function:='public.record_cpa_conversion(uuid,text,text,text,numeric)'::regprocedure;
  v_definition:=pg_get_functiondef(v_function);
  v_old:='v_budget:=least(coalesce(v_campaign.max_budget,0),coalesce(v_campaign.funded_amount,0));';
  v_new:='v_budget:=greatest(coalesce(v_campaign.net_delivery_budget,0),0);';
  IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'CPA budget marker not found'; END IF;
  EXECUTE replace(v_definition,v_old,v_new);

  v_function:='public.record_tracking_click(text,text,text,text,text)'::regprocedure;
  v_definition:=pg_get_functiondef(v_function);
  v_old:='v_budget:=least(coalesce(v_campaign.max_budget,0),coalesce(v_campaign.funded_amount,0));';
  v_new:='v_budget:=greatest(coalesce(v_campaign.net_delivery_budget,0),0);';
  IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'CPC budget marker not found'; END IF;
  EXECUTE replace(v_definition,v_old,v_new);

  v_function:='public.release_manual_submission_payment(uuid)'::regprocedure;
  v_definition:=pg_get_functiondef(v_function);
  v_old:='v_budget:=least(coalesce(v_campaign.max_budget,0),coalesce(v_campaign.funded_amount,0),coalesce(v_funding,0));';
  v_new:='v_budget:=least(greatest(coalesce(v_campaign.net_delivery_budget,0),0),coalesce(v_campaign.max_budget,0),coalesce(v_campaign.funded_amount,0),coalesce(v_funding,0));';
  IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'Manual submission budget marker not found'; END IF;
  EXECUTE replace(v_definition,v_old,v_new);

  v_function:='public.settle_verified_publisher_ad_event()'::regprocedure;
  v_definition:=pg_get_functiondef(v_function);
  v_old:='v_budget:=least(coalesce(v_campaign.max_budget,0),coalesce(v_campaign.funded_amount,0));';
  v_new:='v_budget:=greatest(coalesce(v_campaign.net_delivery_budget,0),0);';
  IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'Publisher event budget marker not found'; END IF;
  EXECUTE replace(v_definition,v_old,v_new);

  v_function:='public.admin_reconcile_campaign_budget(uuid)'::regprocedure;
  v_definition:=pg_get_functiondef(v_function);
  v_old:='v_budget := least(
    greatest(coalesce(v_campaign.max_budget, 0), 0),
    greatest(coalesce(v_campaign.funded_amount, 0), 0)
  )::numeric(18,2);';
  v_new:='v_budget := greatest(coalesce(v_campaign.net_delivery_budget, 0), 0)::numeric(18,2);';
  IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'Admin budget reconciliation marker not found'; END IF;
  EXECUTE replace(v_definition,v_old,v_new);
END $$;
