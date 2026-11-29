-- Count custom CPA action types as verified delivery when calculating retention.
DO $$
DECLARE
  v_definition text;
  v_old text := $old$
  elsif c.payment_method in ('cpa','actions') then
    select coalesce(count(*),0) into delivered
    from public.adbridge_event_assessments a
    where a.campaign_id=p_campaign_id
      and a.source_table in ('cpa_conversion_events','ad_placement_events')
      and a.event_type='conversion'
      and a.verified=true and a.risk_status='low';
$old$;
  v_new text := $new$
  elsif c.payment_method in ('cpa','actions') then
    select
      (select coalesce(count(*),0) from public.adbridge_event_assessments a
       where a.campaign_id=p_campaign_id and a.source_table='cpa_conversion_events'
         and a.verified=true and a.risk_status='low')
      +
      (select coalesce(count(*),0) from public.adbridge_event_assessments a
       where a.campaign_id=p_campaign_id and a.source_table='ad_placement_events'
         and a.event_type in ('conversion','install')
         and a.verified=true and a.risk_status='low')
    into delivered;
$new$;
BEGIN
  v_definition := pg_get_functiondef('public.get_campaign_stop_quote(uuid,text)'::regprocedure);
  IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'CPA retention branch not found; refusing rewrite'; END IF;
  v_definition := replace(v_definition,v_old,v_new);
  EXECUTE v_definition;
END $$;
