-- The admin lifecycle monitor uses the net delivery budget, not gross funding,
-- to decide whether another creator result can be funded.
DO $$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  v_definition:=pg_get_functiondef('public.admin_campaign_lifecycle_overview(text,integer)'::regprocedure);
  v_old:=$old$
      greatest(coalesce(c.funded_amount, 0), 0)::numeric(18,2) as funded_amount,
$old$;
  v_new:=$new$
      greatest(coalesce(c.funded_amount, 0), 0)::numeric(18,2) as funded_amount,
      greatest(coalesce(c.platform_commission_rate,0),0)::numeric(5,2) as platform_commission_rate,
      greatest(coalesce(c.platform_fee_amount,0),0)::numeric(18,2) as platform_fee_amount,
      greatest(coalesce(c.net_delivery_budget,0),0)::numeric(18,2) as net_delivery_budget,
$new$;
  IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'lifecycle campaign columns marker not found'; END IF;
  v_definition:=replace(v_definition,v_old,v_new);

  v_old:=$old$
          greatest(coalesce(c.max_budget, 0), 0),
          greatest(coalesce(c.funded_amount, 0), 0)
$old$;
  v_new:=$new$
          greatest(coalesce(c.net_delivery_budget, 0), 0),
          greatest(coalesce(c.funded_amount, 0), 0)
$new$;
  IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'lifecycle remaining budget marker not found'; END IF;
  v_definition:=replace(v_definition,v_old,v_new);

  v_old:='            ''funded_amount'', funded_amount,';
  v_new:='            ''funded_amount'', funded_amount,
            ''platform_commission_rate'', platform_commission_rate,
            ''platform_fee_amount'', platform_fee_amount,
            ''net_delivery_budget'', net_delivery_budget,';
  IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'lifecycle JSON marker not found'; END IF;
  v_definition:=replace(v_definition,v_old,v_new);
  EXECUTE v_definition;
END $$;
