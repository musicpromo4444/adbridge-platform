CREATE OR REPLACE FUNCTION public.get_my_campaign_budget_summary()
 RETURNS TABLE(held_funding numeric, committed_spend numeric, remaining_budget numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  uid uuid := auth.uid();
  role_name text;
begin
  if uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  select p.role into role_name from public.profiles p where p.id = uid;
  if role_name is null or role_name not in ('advertiser','admin') then
    raise exception 'advertiser access required' using errcode = '42501';
  end if;
  return query
  with owned as (
    select c.id, c.status, coalesce(c.net_delivery_budget,0)::numeric as net_delivery_budget
    from public.campaigns c
    where role_name = 'admin' or c.advertiser_id = uid
  ), ledger as (
    select
      p.campaign_id,
      coalesce(sum(p.amount) filter (where p.type='funding' and p.status in ('held','released')),0)::numeric as funding,
      coalesce(sum(p.amount) filter (where p.type='creator_payment' and p.status in ('pending','held','released')),0)::numeric as committed
    from public.campaign_payments p
    join owned o on o.id=p.campaign_id
    group by p.campaign_id
  )
  select
    coalesce(sum(coalesce(l.funding,0)),0)::numeric,
    coalesce(sum(coalesce(l.committed,0)),0)::numeric,
    coalesce(sum(
      case
        when o.status in ('funded','active','paused')
          then greatest(0,o.net_delivery_budget-coalesce(l.committed,0))
        else 0
      end
    ),0)::numeric
  from owned o
  left join ledger l on l.campaign_id=o.id;
end;
$function$
;