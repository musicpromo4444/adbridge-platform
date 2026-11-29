CREATE OR REPLACE FUNCTION public.confirm_campaign_funding(p_campaign_id uuid, p_provider_reference text, p_paid_amount numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public', 'private', 'pg_temp'
AS $function$
DECLARE
  v_campaign public.campaigns%rowtype;
  v_payment public.campaign_payments%rowtype;
  v_commission_rate numeric(5,2);
  v_platform_fee numeric(18,2);
  v_delivery_budget numeric(18,2);
BEGIN
  IF coalesce(auth.role(),'') <> 'service_role' THEN
    RAISE EXCEPTION 'service role required' USING errcode='42501';
  END IF;
  IF p_campaign_id IS NULL OR nullif(trim(p_provider_reference),'') IS NULL
     OR p_paid_amount IS NULL OR p_paid_amount <= 0 THEN
    RAISE EXCEPTION 'valid campaign, reference and paid amount are required' USING errcode='22023';
  END IF;
  SELECT * INTO v_campaign FROM public.campaigns WHERE id=p_campaign_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'campaign not found' USING errcode='P0002'; END IF;
  SELECT * INTO v_payment FROM public.campaign_payments
   WHERE campaign_id=p_campaign_id AND provider='paystack'
     AND provider_reference=trim(p_provider_reference) AND type='funding'
   FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'pending payment reference does not belong to this campaign' USING errcode='22023'; END IF;
  IF v_payment.status='held' THEN
    RETURN jsonb_build_object('ok',true,'duplicate',true,'funded_amount',v_campaign.funded_amount,
      'platform_commission_rate',v_campaign.platform_commission_rate,
      'platform_fee_amount',v_campaign.platform_fee_amount,
      'net_delivery_budget',v_campaign.net_delivery_budget);
  END IF;
  IF v_payment.status <> 'pending' THEN RAISE EXCEPTION 'payment is not pending' USING errcode='55000'; END IF;
  IF round(p_paid_amount,2) <> round(v_payment.amount,2)
     OR round(p_paid_amount,2) <> round(coalesce(v_campaign.max_budget,0),2) THEN
    RAISE EXCEPTION 'verified payment amount does not match the campaign funding request' USING errcode='22023';
  END IF;

  v_commission_rate:=v_campaign.platform_commission_rate;
  IF v_commission_rate IS NULL THEN
    SELECT coalesce(platform_commission,10) INTO v_commission_rate FROM public.platform_settings WHERE id=1;
    v_commission_rate:=least(100,greatest(0,coalesce(v_commission_rate,10)));
    v_platform_fee:=round(p_paid_amount*v_commission_rate/100,2);
    v_delivery_budget:=round(p_paid_amount-v_platform_fee,2);
  ELSE
    v_commission_rate:=least(100,greatest(0,v_commission_rate));
    v_platform_fee:=coalesce(v_campaign.platform_fee_amount,round(p_paid_amount*v_commission_rate/100,2));
    v_delivery_budget:=coalesce(v_campaign.net_delivery_budget,round(p_paid_amount-v_platform_fee,2));
    IF v_campaign.net_delivery_budget=0 AND p_paid_amount>v_platform_fee THEN
      v_delivery_budget:=round(p_paid_amount-v_platform_fee,2);
    END IF;
  END IF;
  IF v_platform_fee<0 OR v_delivery_budget<0 OR round(v_platform_fee+v_delivery_budget,2)<>round(p_paid_amount,2) THEN
    RAISE EXCEPTION 'campaign funding commission snapshot is invalid' USING errcode='22023';
  END IF;

  UPDATE public.campaign_payments SET status='held' WHERE id=v_payment.id AND status='pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'payment was already processed' USING errcode='55000'; END IF;
  UPDATE public.campaigns SET status='funded',funded_amount=p_paid_amount,
    platform_commission_rate=v_commission_rate,platform_fee_amount=v_platform_fee,
    net_delivery_budget=v_delivery_budget,updated_at=now()
   WHERE id=p_campaign_id;
  IF v_platform_fee>0 THEN
    INSERT INTO public.campaign_payments(campaign_id,amount,type,status,provider)
    VALUES(p_campaign_id,v_platform_fee,'platform_fee','held','AdBridge platform commission');
  END IF;
  RETURN jsonb_build_object('ok',true,'duplicate',false,'funded_amount',p_paid_amount,
    'platform_commission_rate',v_commission_rate,'platform_fee_amount',v_platform_fee,
    'net_delivery_budget',v_delivery_budget,'payment_id',v_payment.id);
END;
$function$;
