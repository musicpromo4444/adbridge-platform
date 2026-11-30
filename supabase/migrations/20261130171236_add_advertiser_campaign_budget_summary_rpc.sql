-- Server-side financial summary used by the advertiser dashboard.
-- Only authenticated advertiser/admin accounts can call this function; rows are scoped
-- to the caller's campaigns (admins see platform totals).
create or replace function public.get_my_campaign_budget_summary()
returns table (
  held_funding numeric,
  committed_spend numeric,
  remaining_budget numeric
)
language plpgsql
security definer
set search_path = ''
as $function$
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
    select c.id
    from public.campaigns c
    where role_name = 'admin' or c.advertiser_id = uid
  ), ledger as (
    select
      p.campaign_id,
      coalesce(sum(p.amount) filter (where p.type='funding' and p.status in ('held','released')),0) as funding,
      coalesce(sum(p.amount) filter (where p.type='refund' and p.status in ('held','released')),0) as refunds,
      coalesce(sum(p.amount) filter (where p.type='creator_payment' and p.status in ('pending','held','released')),0) as committed
    from public.campaign_payments p
    join owned o on o.id=p.campaign_id
    group by p.campaign_id
  )
  select
    coalesce(sum(l.funding),0)::numeric,
    coalesce(sum(l.committed),0)::numeric,
    coalesce(sum(greatest(0,l.funding-l.refunds-l.committed)),0)::numeric
  from ledger l;
end;
$function$;
revoke all on function public.get_my_campaign_budget_summary() from public, anon;
grant execute on function public.get_my_campaign_budget_summary() to authenticated, service_role;
