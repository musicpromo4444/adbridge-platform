-- Retention on campaign closure is based on verified delivery against target,
-- with the retention target calculated from original confirmed funding.
CREATE OR REPLACE FUNCTION private.campaign_cancellation_retention_percent(p_delivery_percent numeric)
RETURNS numeric
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $function$
  SELECT CASE
    WHEN coalesce(p_delivery_percent,0) >= 80 THEN 100::numeric
    WHEN coalesce(p_delivery_percent,0) >= 70 THEN 90::numeric
    WHEN coalesce(p_delivery_percent,0) >= 60 THEN 80::numeric
    WHEN coalesce(p_delivery_percent,0) >= 50 THEN 70::numeric
    WHEN coalesce(p_delivery_percent,0) >= 40 THEN 50::numeric
    WHEN coalesce(p_delivery_percent,0) >= 30 THEN 40::numeric
    WHEN coalesce(p_delivery_percent,0) >= 20 THEN 30::numeric
    ELSE 0::numeric
  END;
$function$;
REVOKE ALL ON FUNCTION private.campaign_cancellation_retention_percent(numeric) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_campaign_stop_quote(p_campaign_id uuid, p_action text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'private', 'pg_temp'
AS $function$
DECLARE
  c public.campaigns%rowtype;
  role_name text := private.current_user_profile_role();
  funded numeric := 0;
  spent numeric := 0;
  already_refunded numeric := 0;
  available numeric := 0;
  delivered numeric := 0;
  target_results numeric := 0;
  delivery_percent numeric := 0;
  fee_pct numeric := 0;
  fee_amount numeric := 0;
  refund_amount numeric := 0;
  target_retention numeric := 0;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING errcode='42501'; END IF;
  IF p_action NOT IN ('paused','closed') THEN RAISE EXCEPTION 'Unsupported stop action' USING errcode='22023'; END IF;
  SELECT * INTO c FROM public.campaigns WHERE id=p_campaign_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Campaign not found' USING errcode='P0002'; END IF;
  IF role_name<>'admin' AND NOT(role_name='advertiser' AND c.advertiser_id=auth.uid()) THEN
    RAISE EXCEPTION 'Not authorized to manage this campaign' USING errcode='42501';
  END IF;
  IF c.status NOT IN ('active','funded','paused') THEN
    RAISE EXCEPTION 'This campaign cannot be paused or closed from its current status' USING errcode='55000';
  END IF;

  SELECT coalesce(sum(amount),0) INTO funded FROM public.campaign_payments
    WHERE campaign_id=p_campaign_id AND type='funding' AND status IN ('held','released');
  SELECT coalesce(sum(amount),0) INTO spent FROM public.campaign_payments
    WHERE campaign_id=p_campaign_id AND
      ((type='creator_payment' AND status IN ('pending','held','released'))
       OR (type='platform_fee' AND status IN ('pending','held','released')));
  SELECT coalesce(sum(amount),0) INTO already_refunded FROM public.campaign_payments
    WHERE campaign_id=p_campaign_id AND type='refund' AND status IN ('pending','held','released','refunded');
  available := greatest(0,funded-spent-already_refunded);
  target_results := greatest(coalesce(c.desired_results,0),0);

  IF c.payment_method IN ('cpm','views') THEN
    SELECT coalesce(sum(s.current_metric),0) INTO delivered FROM public.submissions s
      WHERE s.campaign_id=p_campaign_id AND s.metric_status='verified' AND s.metric_verified_at IS NOT NULL;
    SELECT delivered + coalesce(count(*),0) INTO delivered FROM public.adbridge_event_assessments a
      WHERE a.campaign_id=p_campaign_id AND a.source_table='ad_placement_events'
        AND a.event_type IN ('impression','video_view') AND a.verified=true AND a.risk_status='low';
  ELSIF c.payment_method IN ('cpc','link_traffic') THEN
    SELECT coalesce(count(*),0) INTO delivered FROM public.adbridge_event_assessments a
      WHERE a.campaign_id=p_campaign_id AND a.source_table IN ('tracking_clicks','ad_placement_events')
        AND a.event_type='click' AND a.verified=true AND a.risk_status='low';
  ELSIF c.payment_method IN ('cpi','install') THEN
    SELECT coalesce(count(*),0) INTO delivered FROM public.adbridge_event_assessments a
      WHERE a.campaign_id=p_campaign_id AND a.source_table IN ('cpa_conversion_events','ad_placement_events')
        AND a.event_type='install' AND a.verified=true AND a.risk_status='low';
  ELSIF c.payment_method IN ('cpa','actions') THEN
    SELECT coalesce(count(*),0) INTO delivered FROM public.adbridge_event_assessments a
      WHERE a.campaign_id=p_campaign_id AND a.source_table IN ('cpa_conversion_events','ad_placement_events')
        AND a.event_type='conversion' AND a.verified=true AND a.risk_status='low';
  ELSE
    SELECT coalesce(count(*),0) INTO delivered FROM public.submissions s
      WHERE s.campaign_id=p_campaign_id AND s.status IN ('approved','completed');
  END IF;

  IF target_results>0 THEN delivery_percent := round(least(100,greatest(0,delivered/target_results*100)),2); END IF;
  IF p_action='closed' THEN
    fee_pct := private.campaign_cancellation_retention_percent(delivery_percent);
    target_retention := round(funded*fee_pct/100,2);
    fee_amount := least(available,greatest(0,target_retention-spent));
    refund_amount := greatest(0,available-fee_amount);
  END IF;

  RETURN jsonb_build_object(
    'ok',true,'campaign_id',p_campaign_id,'action',p_action,'currency','NGN',
    'funded_amount',funded,'committed_or_spent',spent,'previous_refunds',already_refunded,
    'unspent_balance',available,'delivered_results',delivered,'target_results',target_results,
    'delivery_percent',delivery_percent,'fee_percent',fee_pct,'retention_percent',fee_pct,
    'retention_amount',target_retention,'fee_amount',fee_amount,'refund_amount',refund_amount,
    'pause_explanation',case when p_action='paused' then 'Pausing temporarily stops delivery. Your remaining campaign funds stay reserved, and no refund or pause fee is applied. You can resume later.' else null end,
    'refund_explanation',case when p_action='closed' then 'Closing permanently ends delivery. The retention percentage is based on verified delivery progress and the original funded budget. Amounts already paid to creators count toward the retention total; the remaining eligible balance becomes a refund request. Provider processing may take additional time.' else null end
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_campaign_stop_fee_policy(p_pause_fee_percent numeric, p_close_fee_percent numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'private', 'pg_temp'
AS $function$
BEGIN
  IF private.current_user_profile_role()<>'admin' THEN RAISE EXCEPTION 'Administrator access required' USING errcode='42501'; END IF;
  IF p_pause_fee_percent IS NULL OR p_close_fee_percent IS NULL OR p_pause_fee_percent<>0 OR p_close_fee_percent<>0 THEN
    RAISE EXCEPTION 'Pause is always free. Closure retention is fixed by verified-delivery tiers and cannot be manually overridden.' USING errcode='22023';
  END IF;
  INSERT INTO public.campaign_stop_fee_policy(id,pause_fee_percent,close_fee_percent,updated_by,updated_at)
  VALUES(1,0,0,auth.uid(),now())
  ON CONFLICT(id) DO UPDATE SET pause_fee_percent=0,close_fee_percent=0,updated_by=auth.uid(),updated_at=now();
  RETURN jsonb_build_object('ok',true,'pause_fee_percent',0,'close_fee_percent',0,
    'retention_tiers',jsonb_build_array(
      jsonb_build_object('delivery_min',20,'retention_percent',30),
      jsonb_build_object('delivery_min',30,'retention_percent',40),
      jsonb_build_object('delivery_min',40,'retention_percent',50),
      jsonb_build_object('delivery_min',50,'retention_percent',70),
      jsonb_build_object('delivery_min',60,'retention_percent',80),
      jsonb_build_object('delivery_min',70,'retention_percent',90),
      jsonb_build_object('delivery_min',80,'retention_percent',100)));
END;
$function$;
