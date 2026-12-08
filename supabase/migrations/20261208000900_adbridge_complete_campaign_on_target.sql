-- Complete campaigns as soon as their verified delivery target is reached.
-- Country-targeted performance campaigns count only trusted, country-matched
-- website/app events; social platform aggregate metrics are not country-verifiable.
create or replace function private.notify_campaign_delivery_milestones(p_campaign_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  c public.campaigns%rowtype;
  v_delivered numeric := 0;
  v_target numeric := 0;
  v_percent integer := 0;
  v_spend numeric := 0;
  v_budget numeric := 0;
  v_key text;
  v_title text;
  v_body text;
  v_count integer;
begin
  select * into c
  from public.campaigns
  where id=p_campaign_id
  for update;

  if not found or c.advertiser_id is null then return; end if;
  v_target:=greatest(coalesce(c.desired_results,0),0);
  if v_target<=0 then return; end if;

  case lower(coalesce(c.payment_method,''))
    when 'cpm' then
      if c.target_country is null then
        select coalesce(sum(x.views),0) into v_delivered
        from (
          select coalesce(external_video_id,id::text) as video_key,max(current_metric) as views
          from public.submissions
          where campaign_id=p_campaign_id and metric_status='verified'
          group by 1
        ) x;
        select v_delivered+count(*) into v_delivered
        from public.ad_placement_events e
        join public.adbridge_event_assessments a
          on a.source_table='ad_placement_events' and a.source_row_id=e.id
        where e.campaign_id=p_campaign_id
          and e.event_type in ('impression','video_view')
          and a.verified and a.risk_status='low';
      else
        select count(*) into v_delivered
        from public.ad_placement_events e
        join public.adbridge_event_assessments a
          on a.source_table='ad_placement_events' and a.source_row_id=e.id
        where e.campaign_id=p_campaign_id
          and e.event_type in ('impression','video_view')
          and a.verified and a.risk_status='low'
          and upper(coalesce(e.country,''))=c.target_country;
      end if;

    when 'views' then
      if c.target_country is null then
        select coalesce(sum(x.views),0) into v_delivered
        from (
          select coalesce(external_video_id,id::text) as video_key,max(current_metric) as views
          from public.submissions
          where campaign_id=p_campaign_id and metric_status='verified'
          group by 1
        ) x;
        select v_delivered+count(*) into v_delivered
        from public.ad_placement_events e
        join public.adbridge_event_assessments a
          on a.source_table='ad_placement_events' and a.source_row_id=e.id
        where e.campaign_id=p_campaign_id
          and e.event_type in ('impression','video_view')
          and a.verified and a.risk_status='low';
      else
        select count(*) into v_delivered
        from public.ad_placement_events e
        join public.adbridge_event_assessments a
          on a.source_table='ad_placement_events' and a.source_row_id=e.id
        where e.campaign_id=p_campaign_id
          and e.event_type in ('impression','video_view')
          and a.verified and a.risk_status='low'
          and upper(coalesce(e.country,''))=c.target_country;
      end if;

    when 'cpc' then
      if c.target_country is null then
        select
          (select count(*) from public.tracking_clicks tc
           join public.tracking_links tl on tl.id=tc.tracking_link_id
           join public.adbridge_event_assessments a
             on a.source_table='tracking_clicks' and a.source_row_id=tc.id
           where tl.campaign_id=p_campaign_id and a.verified and a.risk_status='low')
          +
          (select count(*) from public.ad_placement_events e
           join public.adbridge_event_assessments a
             on a.source_table='ad_placement_events' and a.source_row_id=e.id
           where e.campaign_id=p_campaign_id and e.event_type='click'
             and a.verified and a.risk_status='low')
        into v_delivered;
      else
        select count(*) into v_delivered
        from public.ad_placement_events e
        join public.adbridge_event_assessments a
          on a.source_table='ad_placement_events' and a.source_row_id=e.id
        where e.campaign_id=p_campaign_id and e.event_type='click'
          and a.verified and a.risk_status='low'
          and upper(coalesce(e.country,''))=c.target_country;
      end if;

    when 'link_traffic' then
      if c.target_country is null then
        select
          (select count(*) from public.tracking_clicks tc
           join public.tracking_links tl on tl.id=tc.tracking_link_id
           join public.adbridge_event_assessments a
             on a.source_table='tracking_clicks' and a.source_row_id=tc.id
           where tl.campaign_id=p_campaign_id and a.verified and a.risk_status='low')
          +
          (select count(*) from public.ad_placement_events e
           join public.adbridge_event_assessments a
             on a.source_table='ad_placement_events' and a.source_row_id=e.id
           where e.campaign_id=p_campaign_id and e.event_type='click'
             and a.verified and a.risk_status='low')
        into v_delivered;
      else
        select count(*) into v_delivered
        from public.ad_placement_events e
        join public.adbridge_event_assessments a
          on a.source_table='ad_placement_events' and a.source_row_id=e.id
        where e.campaign_id=p_campaign_id and e.event_type='click'
          and a.verified and a.risk_status='low'
          and upper(coalesce(e.country,''))=c.target_country;
      end if;

    when 'cpi' then
      select count(*) into v_delivered
      from public.ad_placement_events e
      join public.adbridge_event_assessments a
        on a.source_table='ad_placement_events' and a.source_row_id=e.id
      where e.campaign_id=p_campaign_id and e.event_type='install'
        and a.verified and a.risk_status='low'
        and (c.target_country is null or upper(coalesce(e.country,''))=c.target_country);

    when 'cpa' then
      if c.target_country is null then
        select
          (select count(*) from public.cpa_conversion_events ce
           join public.adbridge_event_assessments a
             on a.source_table='cpa_conversion_events' and a.source_row_id=ce.id
           where ce.campaign_id=p_campaign_id and ce.status='approved'
             and a.verified and a.risk_status='low')
          +
          (select count(*) from public.ad_placement_events e
           join public.adbridge_event_assessments a
             on a.source_table='ad_placement_events' and a.source_row_id=e.id
           where e.campaign_id=p_campaign_id and e.event_type='conversion'
             and a.verified and a.risk_status='low')
        into v_delivered;
      else
        select count(*) into v_delivered
        from public.ad_placement_events e
        join public.adbridge_event_assessments a
          on a.source_table='ad_placement_events' and a.source_row_id=e.id
        where e.campaign_id=p_campaign_id and e.event_type='conversion'
          and a.verified and a.risk_status='low'
          and upper(coalesce(e.country,''))=c.target_country;
      end if;

    when 'actions' then
      if c.target_country is null then
        select
          (select count(*) from public.cpa_conversion_events ce
           join public.adbridge_event_assessments a
             on a.source_table='cpa_conversion_events' and a.source_row_id=ce.id
           where ce.campaign_id=p_campaign_id and ce.status='approved'
             and a.verified and a.risk_status='low')
          +
          (select count(*) from public.ad_placement_events e
           join public.adbridge_event_assessments a
             on a.source_table='ad_placement_events' and a.source_row_id=e.id
           where e.campaign_id=p_campaign_id and e.event_type='conversion'
             and a.verified and a.risk_status='low')
        into v_delivered;
      else
        select count(*) into v_delivered
        from public.ad_placement_events e
        join public.adbridge_event_assessments a
          on a.source_table='ad_placement_events' and a.source_row_id=e.id
        where e.campaign_id=p_campaign_id and e.event_type='conversion'
          and a.verified and a.risk_status='low'
          and upper(coalesce(e.country,''))=c.target_country;
      end if;

    else
      select count(*) into v_delivered
      from public.submissions
      where campaign_id=p_campaign_id and status='approved';
  end case;

  v_percent:=least(100,floor((v_delivered*100)/v_target)::integer);
  foreach v_key in array array['25','50','75','90'] loop
    if v_percent>=v_key::integer then
      v_title:=v_key||'% campaign delivery reached';
      v_body:='Your AdBridge campaign "'||c.name||'" has reached '||v_key||'% of its verified delivery target ('||v_delivered::text||' of '||v_target::text||').';
      insert into private.campaign_notification_events(campaign_id,event_key)
      values(p_campaign_id,'delivery_'||v_key)
      on conflict(campaign_id,event_key) do nothing;
      get diagnostics v_count=row_count;
      if v_count>0 then
        insert into public.notifications(user_id,title,body,kind,link)
        values(c.advertiser_id,v_title,v_body,'campaign_progress','/advertiser/results?campaign='||p_campaign_id::text);
      end if;
    end if;
  end loop;

  -- A reached delivery target ends the campaign; the completion trigger
  -- credits any unused net delivery budget to the advertiser wallet.
  if v_delivered>=v_target and c.status in ('funded','active') then
    update public.campaigns
       set status='completed',
           completion_reason='target_reached',
           completed_at=coalesce(completed_at,now()),
           updated_at=now()
     where id=p_campaign_id
       and status in ('funded','active');
  end if;

  v_budget:=greatest(coalesce(c.net_delivery_budget,0),0);
  if v_budget>0 then
    select coalesce(sum(amount),0) into v_spend
    from public.campaign_payments
    where campaign_id=p_campaign_id
      and type='creator_payment'
      and status in ('pending','held','released');
    if v_spend>=v_budget*0.90 then
      insert into private.campaign_notification_events(campaign_id,event_key)
      values(p_campaign_id,'budget_nearly_exhausted')
      on conflict(campaign_id,event_key) do nothing;
      get diagnostics v_count=row_count;
      if v_count>0 then
        insert into public.notifications(user_id,title,body,kind,link)
        values(c.advertiser_id,'Campaign budget nearly exhausted',
          'Your AdBridge campaign "'||c.name||'" has committed at least 90% of its net delivery budget. Review campaign delivery and remaining funds.',
          'campaign_budget','/advertiser/budget');
      end if;
    end if;
  end if;
end;
$function$;
