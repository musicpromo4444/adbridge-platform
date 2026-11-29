create table if not exists private.campaign_notification_events (
 id uuid primary key default gen_random_uuid(),
 campaign_id uuid not null references public.campaigns(id) on delete cascade,
 event_key text not null,
 created_at timestamptz not null default now(),
 unique(campaign_id,event_key)
);
revoke all on private.campaign_notification_events from anon,authenticated;

create or replace function private.notify_campaign_delivery_milestones(p_campaign_id uuid)
returns void language plpgsql security definer set search_path to ''
as $function$
declare c public.campaigns%rowtype;v_delivered numeric:=0;v_target numeric:=0;v_percent integer:=0;v_spend numeric:=0;v_budget numeric:=0;v_key text;v_title text;v_body text;v_count integer;
begin
 select * into c from public.campaigns where id=p_campaign_id;
 if not found or c.advertiser_id is null then return;end if;
 v_target:=greatest(coalesce(c.desired_results,0),0);if v_target<=0 then return;end if;
 case lower(coalesce(c.payment_method,''))
  when 'cpm' then
   select coalesce(sum(x.views),0) into v_delivered from (select coalesce(external_video_id,id::text) video_key,max(current_metric) views from public.submissions where campaign_id=p_campaign_id and metric_status='verified' group by 1) x;
   select v_delivered+count(*) into v_delivered from public.ad_placement_events e join public.adbridge_event_assessments a on a.source_table='ad_placement_events' and a.source_row_id=e.id where e.campaign_id=p_campaign_id and e.event_type='impression' and a.verified and a.risk_status='low';
  when 'cpc' then
   select (select count(*) from public.tracking_clicks tc join public.tracking_links tl on tl.id=tc.tracking_link_id join public.adbridge_event_assessments a on a.source_table='tracking_clicks' and a.source_row_id=tc.id where tl.campaign_id=p_campaign_id and a.verified and a.risk_status='low')+(select count(*) from public.ad_placement_events e join public.adbridge_event_assessments a on a.source_table='ad_placement_events' and a.source_row_id=e.id where e.campaign_id=p_campaign_id and e.event_type='click' and a.verified and a.risk_status='low') into v_delivered;
  when 'link_traffic' then
   select (select count(*) from public.tracking_clicks tc join public.tracking_links tl on tl.id=tc.tracking_link_id join public.adbridge_event_assessments a on a.source_table='tracking_clicks' and a.source_row_id=tc.id where tl.campaign_id=p_campaign_id and a.verified and a.risk_status='low')+(select count(*) from public.ad_placement_events e join public.adbridge_event_assessments a on a.source_table='ad_placement_events' and a.source_row_id=e.id where e.campaign_id=p_campaign_id and e.event_type='click' and a.verified and a.risk_status='low') into v_delivered;
  when 'cpi' then
   select count(*) into v_delivered from public.ad_placement_events e join public.adbridge_event_assessments a on a.source_table='ad_placement_events' and a.source_row_id=e.id where e.campaign_id=p_campaign_id and e.event_type='install' and a.verified and a.risk_status='low';
  when 'cpa' then
   select (select count(*) from public.cpa_conversion_events ce join public.adbridge_event_assessments a on a.source_table='cpa_conversion_events' and a.source_row_id=ce.id where ce.campaign_id=p_campaign_id and ce.status='approved' and a.verified and a.risk_status='low')+(select count(*) from public.ad_placement_events e join public.adbridge_event_assessments a on a.source_table='ad_placement_events' and a.source_row_id=e.id where e.campaign_id=p_campaign_id and e.event_type='conversion' and a.verified and a.risk_status='low') into v_delivered;
  else
   select count(*) into v_delivered from public.submissions where campaign_id=p_campaign_id and status='approved';
 end case;
 v_percent:=least(100,floor((v_delivered*100)/v_target)::integer);
 foreach v_key in array array['25','50','75','90'] loop
  if v_percent>=v_key::integer then
   v_title:=v_key||'% campaign delivery reached';
   v_body:='Your AdBridge campaign "'||c.name||'" has reached '||v_key||'% of its verified delivery target ('||v_delivered::text||' of '||v_target::text||').';
   insert into private.campaign_notification_events(campaign_id,event_key) values(p_campaign_id,'delivery_'||v_key) on conflict(campaign_id,event_key) do nothing;
   get diagnostics v_count=row_count;
   if v_count>0 then insert into public.notifications(user_id,title,body,kind,link) values(c.advertiser_id,v_title,v_body,'campaign_progress','/advertiser/results?campaign='||p_campaign_id::text);end if;
  end if;
 end loop;
 v_budget:=greatest(coalesce(c.net_delivery_budget,0),0);
 if v_budget>0 then
  select coalesce(sum(amount),0) into v_spend from public.campaign_payments where campaign_id=p_campaign_id and type='creator_payment' and status in ('pending','held','released');
  if v_spend>=v_budget*0.90 then
   insert into private.campaign_notification_events(campaign_id,event_key) values(p_campaign_id,'budget_nearly_exhausted') on conflict(campaign_id,event_key) do nothing;
   get diagnostics v_count=row_count;
   if v_count>0 then insert into public.notifications(user_id,title,body,kind,link) values(c.advertiser_id,'Campaign budget nearly exhausted','Your AdBridge campaign "'||c.name||'" has committed at least 90% of its net delivery budget. Review campaign delivery and remaining funds.','campaign_budget','/advertiser/budget');end if;
  end if;
 end if;
end;
$function$;

create or replace function private.campaign_delivery_milestone_trigger()
returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
 if tg_table_name='submissions' then
  perform private.notify_campaign_delivery_milestones(coalesce(new.campaign_id,old.campaign_id));
 elsif tg_table_name='tracking_clicks' then
  perform private.notify_campaign_delivery_milestones((select campaign_id from public.tracking_links where id=coalesce(new.tracking_link_id,old.tracking_link_id)));
 elsif tg_table_name in ('cpa_conversion_events','ad_placement_events','campaign_payments') then
  perform private.notify_campaign_delivery_milestones(coalesce(new.campaign_id,old.campaign_id));
 end if;
 return null;
end;
$function$;

drop trigger if exists campaign_delivery_milestone_submission on public.submissions;
create trigger campaign_delivery_milestone_submission after insert or update of status,current_metric,metric_status on public.submissions for each row execute function private.campaign_delivery_milestone_trigger();
drop trigger if exists campaign_delivery_milestone_click on public.tracking_clicks;
create trigger campaign_delivery_milestone_click after insert on public.tracking_clicks for each row execute function private.campaign_delivery_milestone_trigger();
drop trigger if exists campaign_delivery_milestone_conversion on public.cpa_conversion_events;
create trigger campaign_delivery_milestone_conversion after insert or update of status on public.cpa_conversion_events for each row execute function private.campaign_delivery_milestone_trigger();
drop trigger if exists campaign_delivery_milestone_publisher_event on public.ad_placement_events;
create trigger campaign_delivery_milestone_publisher_event after insert on public.ad_placement_events for each row execute function private.campaign_delivery_milestone_trigger();
drop trigger if exists campaign_delivery_milestone_payment on public.campaign_payments;
create trigger campaign_delivery_milestone_payment after insert or update of status on public.campaign_payments for each row execute function private.campaign_delivery_milestone_trigger();

revoke all on function private.notify_campaign_delivery_milestones(uuid) from public,anon,authenticated;
revoke all on function private.campaign_delivery_milestone_trigger() from public,anon,authenticated;