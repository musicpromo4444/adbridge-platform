-- Make advertiser placement analytics report only target-country events for
-- country-targeted campaigns, and expose the country-verified view count explicitly.
do $migration$
declare
  v_definition text := pg_get_functiondef('public.get_campaign_measurement_summary(uuid)'::regprocedure);
  v_old text;
  v_new text;
begin
  v_old := 'where e.campaign_id=c.id';
  v_new := 'where e.campaign_id=c.id and (c.target_country is null or upper(coalesce(e.country, ''''))=c.target_country)';
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate advertiser placement event filters';
  end if;
  v_definition := replace(v_definition,v_old,v_new);

  v_old := '''metric_checks'',(select count(*) from public.submission_metrics sm';
  v_new := '''target_country_verified_views'',(select count(*) from public.ad_placement_events e join public.adbridge_event_assessments a on a.source_table=''ad_placement_events'' and a.source_row_id=e.id and a.verified=true and a.risk_status=''low'' where e.campaign_id=c.id and e.event_type in (''impression'',''video_view'') and c.target_country is not null and upper(coalesce(e.country, ''''))=c.target_country),'
    || '''metric_checks'',(select count(*) from public.submission_metrics sm';
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate advertiser metric-check field';
  end if;
  v_definition := replace(v_definition,v_old,v_new);

  execute v_definition;
end;
$migration$;
