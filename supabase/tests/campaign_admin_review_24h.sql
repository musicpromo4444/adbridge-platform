-- Structural assertions for the campaign review and launch scheduler.
DO $$
BEGIN
  IF to_regprocedure('public.admin_review_campaign(uuid,text,text,text)') IS NULL
     OR to_regprocedure('private.activate_due_campaigns()') IS NULL THEN
    RAISE EXCEPTION 'Campaign review or scheduled activation function missing';
  END IF;
  IF NOT EXISTS(select 1 from cron.job where jobname='adbridge-approved-campaign-activation' and schedule='* * * * *') THEN
    RAISE EXCEPTION 'Campaign activation scheduler is not scheduled each minute';
  END IF;
  IF position('scheduled_launch_at' in pg_get_functiondef('public.admin_campaign_lifecycle_overview(text,integer)'::regprocedure))=0
     OR position('admin_review_status' in pg_get_functiondef('public.admin_campaign_lifecycle_overview(text,integer)'::regprocedure))=0 THEN
    RAISE EXCEPTION 'Lifecycle monitor does not expose review/launch fields';
  END IF;
  IF position('24 hours' in pg_get_functiondef('public.admin_review_campaign(uuid,text,text,text)'::regprocedure))=0
     OR position('full refund including platform commission' in pg_get_functiondef('public.admin_review_campaign(uuid,text,text,text)'::regprocedure))=0 THEN
    RAISE EXCEPTION 'Review decision does not enforce 24-hour approval or commission refund';
  END IF;
  IF position('admin_review_status' in pg_get_functiondef('public.set_campaign_status(uuid,text)'::regprocedure))=0
     OR position('scheduled_launch_at' in pg_get_functiondef('public.set_campaign_status(uuid,text)'::regprocedure))=0 THEN
    RAISE EXCEPTION 'Direct activation does not enforce approval schedule';
  END IF;
END $$;
