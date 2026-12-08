-- Keep cancellation estimates aligned with the campaign's target audience.
-- Social platform APIs return aggregate post views, not viewer-country breakdowns;
-- once a campaign has a target country, only country-verified website/app events
-- can count toward country-specific delivery progress.
do $migration$
declare
  v_definition text := pg_get_functiondef('public.get_campaign_stop_quote(uuid,text)'::regprocedure);
  v_old text;
  v_new text;
begin
  v_old := $old$
    select coalesce(sum(s.current_metric),0) into delivered
    from public.submissions s
    where s.campaign_id=p_campaign_id
      and s.metric_status='verified'
      and s.metric_verified_at is not null;
    select delivered + coalesce(count(*),0) into delivered
    from public.adbridge_event_assessments a
    where a.campaign_id=p_campaign_id
      and a.source_table='ad_placement_events'
      and a.event_type in ('impression','video_view')
      and a.verified=true and a.risk_status='low';
$old$;
  v_new := $new$
    if c.target_country is null then
      select coalesce(sum(s.current_metric),0) into delivered
      from public.submissions s
      where s.campaign_id=p_campaign_id
        and s.metric_status='verified'
        and s.metric_verified_at is not null;
    else
      -- Social post metrics are aggregate and cannot be attributed to a country.
      delivered := 0;
    end if;
    select delivered + coalesce(count(*),0) into delivered
    from public.adbridge_event_assessments a
    join public.ad_placement_events e on e.id=a.source_row_id
    where a.campaign_id=p_campaign_id
      and a.source_table='ad_placement_events'
      and a.event_type in ('impression','video_view')
      and a.verified=true and a.risk_status='low'
      and (c.target_country is null or upper(coalesce(e.country,''))=c.target_country);
$new$;
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate CPM delivery calculation in get_campaign_stop_quote';
  end if;
  v_definition := replace(v_definition,v_old,v_new);

  v_old := $old$
    select coalesce(count(*),0) into delivered
    from public.adbridge_event_assessments a
    where a.campaign_id=p_campaign_id
      and a.source_table in ('tracking_clicks','ad_placement_events')
      and a.event_type='click'
      and a.verified=true and a.risk_status='low';
$old$;
  v_new := $new$
    if c.target_country is null then
      select coalesce(count(*),0) into delivered
      from public.adbridge_event_assessments a
      where a.campaign_id=p_campaign_id
        and a.source_table in ('tracking_clicks','ad_placement_events')
        and a.event_type='click'
        and a.verified=true and a.risk_status='low';
    else
      select coalesce(count(*),0) into delivered
      from public.adbridge_event_assessments a
      join public.ad_placement_events e on e.id=a.source_row_id
      where a.campaign_id=p_campaign_id
        and a.source_table='ad_placement_events'
        and a.event_type='click'
        and a.verified=true and a.risk_status='low'
        and upper(coalesce(e.country,''))=c.target_country;
    end if;
$new$;
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate CPC delivery calculation in get_campaign_stop_quote';
  end if;
  v_definition := replace(v_definition,v_old,v_new);

  v_old := $old$
    select coalesce(count(*),0) into delivered
    from public.adbridge_event_assessments a
    where a.campaign_id=p_campaign_id
      and a.source_table in ('cpa_conversion_events','ad_placement_events')
      and a.event_type='install'
      and a.verified=true and a.risk_status='low';
$old$;
  v_new := $new$
    if c.target_country is null then
      select coalesce(count(*),0) into delivered
      from public.adbridge_event_assessments a
      where a.campaign_id=p_campaign_id
        and a.source_table in ('cpa_conversion_events','ad_placement_events')
        and a.event_type='install'
        and a.verified=true and a.risk_status='low';
    else
      select coalesce(count(*),0) into delivered
      from public.adbridge_event_assessments a
      join public.ad_placement_events e on e.id=a.source_row_id
      where a.campaign_id=p_campaign_id
        and a.source_table='ad_placement_events'
        and a.event_type='install'
        and a.verified=true and a.risk_status='low'
        and upper(coalesce(e.country,''))=c.target_country;
    end if;
$new$;
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate CPI delivery calculation in get_campaign_stop_quote';
  end if;
  v_definition := replace(v_definition,v_old,v_new);

  v_old := $old$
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
$old$;
  v_new := $new$
    if c.target_country is null then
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
    else
      select coalesce(count(*),0) into delivered
      from public.adbridge_event_assessments a
      join public.ad_placement_events e on e.id=a.source_row_id
      where a.campaign_id=p_campaign_id
        and a.source_table='ad_placement_events'
        and a.event_type in ('conversion','install')
        and a.verified=true and a.risk_status='low'
        and upper(coalesce(e.country,''))=c.target_country;
    end if;
$new$;
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate CPA delivery calculation in get_campaign_stop_quote';
  end if;
  v_definition := replace(v_definition,v_old,v_new);

  execute v_definition;
end;
$migration$;
