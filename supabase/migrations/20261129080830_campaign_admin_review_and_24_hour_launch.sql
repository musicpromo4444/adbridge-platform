ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS admin_review_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS review_reason text,
  ADD COLUMN IF NOT EXISTS correction_required text,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid,
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS scheduled_launch_at timestamptz;

ALTER TABLE public.campaigns
  ADD CONSTRAINT campaigns_admin_review_status_check
  CHECK (admin_review_status IN ('pending','approved','rejected'));

UPDATE public.campaigns
SET admin_review_status='approved',
    approved_at=coalesce(approved_at,updated_at,created_at),
    scheduled_launch_at=coalesce(scheduled_launch_at,updated_at,created_at)
WHERE status IN ('active','paused','completed')
  AND admin_review_status='pending';

CREATE OR REPLACE FUNCTION public.admin_review_campaign(p_campaign_id uuid,p_decision text,p_reason text,p_correction text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path='public','private','pg_temp'
AS $function$
DECLARE
  c public.campaigns%rowtype;
  role_name text:=private.current_user_profile_role();
  refund_amount numeric:=0;
  previous_refunds numeric:=0;
  creator_spend numeric:=0;
  v_refund_payment_id uuid;
  v_schedule timestamptz;
BEGIN
  IF auth.uid() IS NULL OR role_name<>'admin' THEN RAISE EXCEPTION 'Administrator access required' USING errcode='42501'; END IF;
  IF p_decision NOT IN ('approve','reject') THEN RAISE EXCEPTION 'Review decision must be approve or reject' USING errcode='22023'; END IF;
  SELECT * INTO c FROM public.campaigns WHERE id=p_campaign_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Campaign not found' USING errcode='P0002'; END IF;
  IF c.status NOT IN ('draft','funded') THEN RAISE EXCEPTION 'Only draft or funded campaigns can be reviewed' USING errcode='55000'; END IF;

  IF p_decision='approve' THEN
    IF c.status<>'funded' OR coalesce(c.funded_amount,0)<coalesce(c.max_budget,0) OR coalesce(c.net_delivery_budget,0)<=0 THEN
      RAISE EXCEPTION 'Approval requires full gross funding and a positive net delivery budget' USING errcode='55000';
    END IF;
    v_schedule:=now()+interval '24 hours';
    UPDATE public.campaigns SET admin_review_status='approved',review_reason=null,correction_required=null,
      reviewed_by=auth.uid(),reviewed_at=now(),approved_at=now(),scheduled_launch_at=v_schedule,
      status='funded',updated_at=now() WHERE id=p_campaign_id;
    INSERT INTO public.notifications(user_id,title,body,kind,link,campaign_id)
    VALUES(c.advertiser_id,'Campaign approved',
      'Your campaign was approved and is scheduled to launch after the 24-hour notice period. Scheduled launch: '||to_char(v_schedule at time zone 'UTC','YYYY-MM-DD HH24:MI UTC'),
      'campaign_review','/advertiser/campaigns',p_campaign_id);
    RETURN jsonb_build_object('ok',true,'decision','approved','scheduled_launch_at',v_schedule,'status','funded');
  END IF;

  IF nullif(trim(coalesce(p_reason,'')),'') IS NULL OR nullif(trim(coalesce(p_correction,'')),'') IS NULL THEN
    RAISE EXCEPTION 'A specific rejection reason and correction are required' USING errcode='22023';
  END IF;
  IF c.status='funded' THEN
    SELECT coalesce(sum(amount),0) INTO creator_spend FROM public.campaign_payments
      WHERE campaign_id=p_campaign_id AND type='creator_payment' AND status IN ('pending','held','released');
    IF creator_spend>0
      OR EXISTS(SELECT 1 FROM public.submissions s WHERE s.campaign_id=p_campaign_id AND s.status IN ('approved','completed'))
      OR EXISTS(SELECT 1 FROM public.submissions s WHERE s.campaign_id=p_campaign_id AND s.metric_status='verified' AND coalesce(s.current_metric,0)>0)
      OR EXISTS(SELECT 1 FROM public.adbridge_event_assessments a WHERE a.campaign_id=p_campaign_id AND a.verified=true AND a.risk_status='low') THEN
      RAISE EXCEPTION 'Campaign already has verified delivery or creator work. Use the campaign stop retention quote instead.' USING errcode='55000';
    END IF;
    SELECT coalesce(sum(amount),0) INTO previous_refunds FROM public.campaign_payments
      WHERE campaign_id=p_campaign_id AND type='refund' AND status IN ('pending','held','released','refunded');
    refund_amount:=greatest(0,coalesce(c.funded_amount,0)-previous_refunds);
  END IF;

  UPDATE public.campaigns SET admin_review_status='rejected',review_reason=trim(p_reason),
    correction_required=trim(p_correction),reviewed_by=auth.uid(),reviewed_at=now(),
    approved_at=null,scheduled_launch_at=null,status=case when c.status='funded' then 'closed' else 'draft' end,
    updated_at=now() WHERE id=p_campaign_id;
  IF refund_amount>0 THEN
    INSERT INTO public.campaign_payments(campaign_id,amount,type,status,provider)
    VALUES(p_campaign_id,refund_amount,'refund','pending','AdBridge campaign rejection refund')
    RETURNING id INTO v_refund_payment_id;
  END IF;
  INSERT INTO public.notifications(user_id,title,body,kind,link,campaign_id,reference_id)
  VALUES(c.advertiser_id,'Campaign rejected',
    'Reason: '||trim(p_reason)||' Correction required: '||trim(p_correction)||
      case when refund_amount>0 then ' A full refund including platform commission has been requested.' else ' Update the draft and resubmit.' end,
    'campaign_review','/advertiser/campaigns',p_campaign_id,v_refund_payment_id);
  RETURN jsonb_build_object('ok',true,'decision','rejected','status',case when c.status='funded' then 'closed' else 'draft' end,
    'refund_amount',refund_amount,'refund_payment_id',v_refund_payment_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_review_campaign(uuid,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_review_campaign(uuid,text,text,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION private.activate_due_campaigns()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE v_count integer:=0;
BEGIN
  WITH due AS (
    UPDATE public.campaigns c SET status='active',updated_at=now()
    WHERE c.status='funded' AND c.admin_review_status='approved'
      AND c.scheduled_launch_at<=now()
      AND coalesce(c.funded_amount,0)>=coalesce(c.max_budget,0)
      AND coalesce(c.net_delivery_budget,0)>0
    RETURNING c.id,c.advertiser_id,c.name
  )
  INSERT INTO public.notifications(user_id,title,body,kind,link,campaign_id)
  SELECT d.advertiser_id,'Campaign is now live',
    'Your approved campaign "'||coalesce(d.name,'campaign')||'" has reached its scheduled launch time and is now active.',
    'campaign_started','/advertiser/campaigns',d.id
  FROM due d;
  GET DIAGNOSTICS v_count=ROW_COUNT;
  RETURN v_count;
END;
$function$;

REVOKE ALL ON FUNCTION private.activate_due_campaigns() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.activate_due_campaigns() TO service_role;

DO $$
DECLARE v_definition text; v_old text; v_new text;
BEGIN
  v_definition:=pg_get_functiondef('public.set_campaign_status(uuid,text)'::regprocedure);
  v_old:='or coalesce(v_campaign.net_delivery_budget,0) <= 0';
  v_new:='or coalesce(v_campaign.net_delivery_budget,0) <= 0
    or coalesce(v_campaign.admin_review_status,''pending'') <> ''approved''
    or coalesce(v_campaign.scheduled_launch_at,now()+interval ''1 day'') > now()';
  IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'Activation review marker not found'; END IF;
  v_definition:=replace(v_definition,v_old,v_new);
  v_old:='campaign requires confirmed full funding and a positive net delivery budget before activation';
  v_new:='campaign requires full funding, positive net delivery budget, admin approval and an elapsed 24-hour notice period before activation';
  IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'Activation review message marker not found'; END IF;
  v_definition:=replace(v_definition,v_old,v_new);
  EXECUTE v_definition;
END $$;

DO $$
DECLARE v_definition text; v_old text; v_new text;
BEGIN
  v_definition:=pg_get_functiondef('public.update_campaign_draft(uuid,text,text,text,text,numeric,numeric,integer)'::regprocedure);
  v_old:='platform_commission_rate=null,platform_fee_amount=0,net_delivery_budget=0,updated_at=now()';
  v_new:='platform_commission_rate=null,platform_fee_amount=0,net_delivery_budget=0,
  admin_review_status=''pending'',review_reason=null,correction_required=null,reviewed_by=null,reviewed_at=null,approved_at=null,scheduled_launch_at=null,updated_at=now()';
  IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'Draft review reset marker not found'; END IF;
  v_definition:=replace(v_definition,v_old,v_new);
  EXECUTE v_definition;
END $$;

DO $$
DECLARE v_definition text; v_old text; v_new text;
BEGIN
  v_definition:=pg_get_functiondef('public.admin_campaign_lifecycle_overview(text,integer)'::regprocedure);
  v_old:='      greatest(coalesce(c.net_delivery_budget,0),0)::numeric(18,2) as net_delivery_budget,';
  v_new:='      greatest(coalesce(c.net_delivery_budget,0),0)::numeric(18,2) as net_delivery_budget,
      c.admin_review_status,c.review_reason,c.correction_required,c.approved_at,c.scheduled_launch_at,';
  IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'Lifecycle review fields marker not found'; END IF;
  v_definition:=replace(v_definition,v_old,v_new);
  v_old:='            ''net_delivery_budget'', net_delivery_budget,';
  v_new:='            ''net_delivery_budget'', net_delivery_budget,
            ''admin_review_status'',admin_review_status,
            ''review_reason'',review_reason,
            ''correction_required'',correction_required,
            ''approved_at'',approved_at,
            ''scheduled_launch_at'',scheduled_launch_at,';
  IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'Lifecycle review JSON marker not found'; END IF;
  v_definition:=replace(v_definition,v_old,v_new);
  EXECUTE v_definition;
END $$;

DO $$
DECLARE v_job bigint;
BEGIN
  SELECT jobid INTO v_job FROM cron.job WHERE jobname='adbridge-approved-campaign-activation';
  IF v_job IS NOT NULL THEN PERFORM cron.unschedule(v_job); END IF;
  PERFORM cron.schedule('adbridge-approved-campaign-activation','* * * * *','select private.activate_due_campaigns();');
END $$;
