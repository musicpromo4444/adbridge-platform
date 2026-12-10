CREATE OR REPLACE FUNCTION private.notify_campaign_completion()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_reason text := coalesce(new.completion_reason, 'manual');
  v_reason_text text;
begin
  if new.status <> 'completed' or old.status = 'completed' then
    return new;
  end if;

  v_reason_text := case v_reason
    when 'budget_exhausted' then 'the funded budget cannot cover another payable result'
    when 'target_reached' then 'the configured campaign target has been reached'
    else 'an administrator marked the campaign complete'
  end;

  with recipients as (
    select new.advertiser_id as user_id, 'advertiser'::text as audience
    where new.advertiser_id is not null
    union all
    select cc.creator_id, 'creator'::text
    from public.creator_campaigns cc
    where cc.campaign_id = new.id
      and cc.creator_id is not null
    union all
    select pc.publisher_id, 'placement_creator'::text
    from public.publisher_campaigns pc
    where pc.campaign_id = new.id
      and pc.publisher_id is not null
  ),
  deduplicated_recipients as (
    select user_id, min(audience) as audience
    from recipients
    group by user_id
  )
  insert into public.notifications (
    user_id,
    campaign_id,
    kind,
    completion_reason,
    title,
    body,
    link
  )
  select
    recipient.user_id,
    new.id,
    'campaign_completed',
    v_reason,
    case
      when recipient.audience = 'advertiser' then 'Campaign completed'
      else 'Campaign delivery ended'
    end,
    case
      when recipient.audience = 'advertiser' then
        'Your campaign "' || new.name || '" ended because ' || v_reason_text || '. Review the campaign results and budget.'
      else
        'Campaign "' || new.name || '" ended because ' || v_reason_text || '. This does not confirm payment; check your AdBridge earnings ledger for any released amount.'
    end,
    case
      when recipient.audience = 'advertiser' then '/advertiser/campaigns'
      when recipient.audience = 'creator' then '/creator/work'
      when recipient.audience = 'placement_creator' then '/creator/publishing/applications'
      else '/creator'
    end
  from deduplicated_recipients recipient
  on conflict (campaign_id, user_id, kind)
    where kind = 'campaign_completed'
  do nothing;

  return new;
end;
$function$
;