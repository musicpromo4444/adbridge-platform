CREATE OR REPLACE FUNCTION public.update_campaign_draft(p_campaign_id uuid,p_name text,p_instructions text,p_platform text,p_payment_method text,p_payment_rate numeric,p_max_budget numeric,p_desired_results integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path='public','private','pg_temp'
AS $function$
DECLARE
 v_campaign public.campaigns%rowtype;
 v_role text:=private.current_user_profile_role();
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication required' USING errcode='42501'; END IF;
 SELECT * INTO v_campaign FROM public.campaigns WHERE id=p_campaign_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'campaign not found' USING errcode='P0002'; END IF;
 IF v_role<>'admin' AND NOT(v_role='advertiser' AND v_campaign.advertiser_id=auth.uid()) THEN
  RAISE EXCEPTION 'not authorized to edit this campaign' USING errcode='42501';
 END IF;
 IF v_campaign.status<>'draft' OR coalesce(v_campaign.funded_amount,0)>0 THEN
  RAISE EXCEPTION 'campaign terms are locked after funding; create a new draft to change the payment model or budget' USING errcode='55000';
 END IF;
 IF EXISTS(SELECT 1 FROM public.campaign_payments WHERE campaign_id=p_campaign_id AND type='funding' AND status='pending') THEN
  RAISE EXCEPTION 'A funding checkout is pending. Complete or reconcile it before editing this draft.' USING errcode='55000';
 END IF;
 IF nullif(trim(p_name),'') IS NULL OR nullif(trim(p_instructions),'') IS NULL THEN
  RAISE EXCEPTION 'campaign name and instructions are required' USING errcode='22023';
 END IF;
 IF p_payment_method NOT IN ('cpm','cpc','cpi','cpa','link_traffic','product_placement','brand_mention','partnership','job') THEN
  RAISE EXCEPTION 'unsupported payment model' USING errcode='22023';
 END IF;
 IF coalesce(p_payment_rate,0)<=0 OR coalesce(p_max_budget,0)<=0 OR coalesce(p_desired_results,0)<=0 THEN
  RAISE EXCEPTION 'rate, budget and target must all be greater than zero' USING errcode='22023';
 END IF;
 IF p_payment_method IN ('cpc','link_traffic','cpi','cpa') AND NOT EXISTS(SELECT 1 FROM public.campaign_destination_urls d WHERE d.campaign_id=p_campaign_id) THEN
  RAISE EXCEPTION 'this payment model requires a saved destination URL' USING errcode='22023';
 END IF;
 UPDATE public.campaigns SET name=trim(p_name),instructions=trim(p_instructions),platform=p_platform,
  payment_method=p_payment_method,payment_rate=p_payment_rate,max_budget=p_max_budget,desired_results=p_desired_results,
  platform_commission_rate=NULL,platform_fee_amount=0,net_delivery_budget=0,updated_at=now()
 WHERE id=p_campaign_id;
 RETURN jsonb_build_object('ok',true,'campaign_id',p_campaign_id);
END;
$function$;
