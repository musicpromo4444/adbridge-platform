-- Advertiser wallet ledger. Surplus is credited only when a campaign
-- transitions to completed; closed/cancelled campaigns continue through the
-- separate Paystack refund flow.
create table if not exists public.advertiser_wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  advertiser_id uuid not null references public.profiles(id) on delete restrict,
  campaign_id uuid references public.campaigns(id) on delete restrict,
  entry_type text not null check (entry_type in ('credit','debit')),
  reason text not null check (reason in ('campaign_surplus','campaign_funding','manual_adjustment','refund')),
  amount numeric(18,2) not null check (amount > 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  reference text not null unique,
  description text,
  created_at timestamptz not null default now()
);

create unique index if not exists advertiser_wallet_campaign_surplus_once
  on public.advertiser_wallet_transactions(campaign_id)
  where campaign_id is not null and reason='campaign_surplus';

create index if not exists advertiser_wallet_transactions_owner_created
  on public.advertiser_wallet_transactions(advertiser_id,created_at desc);

alter table public.advertiser_wallet_transactions enable row level security;

revoke all on public.advertiser_wallet_transactions from public, anon, authenticated;
grant select on public.advertiser_wallet_transactions to authenticated;

drop policy if exists "advertisers read own wallet transactions" on public.advertiser_wallet_transactions;
create policy "advertisers read own wallet transactions"
  on public.advertiser_wallet_transactions
  for select to authenticated
  using (
    advertiser_id = (select auth.uid())
    and private.current_user_profile_role() = 'advertiser'
  );

create or replace function public.credit_advertiser_campaign_surplus()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_creator_committed numeric(18,2);
  v_refunds_reserved numeric(18,2);
  v_surplus numeric(18,2);
begin
  if new.status <> 'completed' or old.status = 'completed' then
    return new;
  end if;

  select coalesce(sum(cp.amount),0)::numeric(18,2)
    into v_creator_committed
  from public.campaign_payments cp
  where cp.campaign_id = new.id
    and cp.type = 'creator_payment'
    and cp.status in ('pending','held','released');

  select coalesce(sum(cp.amount),0)::numeric(18,2)
    into v_refunds_reserved
  from public.campaign_payments cp
  where cp.campaign_id = new.id
    and cp.type = 'refund'
    and cp.status in ('pending','held','released','refunded');

  v_surplus := greatest(
    coalesce(new.net_delivery_budget,0) - v_creator_committed - v_refunds_reserved,
    0
  )::numeric(18,2);

  if v_surplus <= 0 then
    return new;
  end if;

  insert into public.advertiser_wallet_transactions(
    advertiser_id,campaign_id,entry_type,reason,amount,currency,reference,description
  )
  values(
    new.advertiser_id,
    new.id,
    'credit',
    'campaign_surplus',
    v_surplus,
    'NGN',
    'campaign-surplus:' || new.id::text,
    'Unused net delivery budget credited after campaign completion'
  )
  on conflict do nothing;

  return new;
end;
$function$;

revoke all on function public.credit_advertiser_campaign_surplus() from public, anon, authenticated;

drop trigger if exists campaign_completion_wallet_credit on public.campaigns;
create trigger campaign_completion_wallet_credit
  after update of status on public.campaigns
  for each row
  when (new.status = 'completed' and old.status is distinct from 'completed')
  execute function public.credit_advertiser_campaign_surplus();

create or replace function public.get_my_advertiser_wallet_summary()
returns jsonb
language plpgsql
security definer
set search_path to 'public','private','pg_temp'
as $function$
declare
  v_balance numeric(18,2);
  v_credits numeric(18,2);
  v_debits numeric(18,2);
  v_entries jsonb;
begin
  if auth.uid() is null or private.current_user_profile_role() <> 'advertiser' then
    raise exception 'advertiser access required' using errcode='42501';
  end if;

  select
    coalesce(sum(case when entry_type='credit' then amount else 0 end),0)::numeric(18,2),
    coalesce(sum(case when entry_type='debit' then amount else 0 end),0)::numeric(18,2)
  into v_credits,v_debits
  from public.advertiser_wallet_transactions
  where advertiser_id=auth.uid();

  v_balance := greatest(v_credits-v_debits,0)::numeric(18,2);

  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb)
    into v_entries
  from (
    select id,campaign_id,entry_type,reason,amount,currency,reference,description,created_at
    from public.advertiser_wallet_transactions
    where advertiser_id=auth.uid()
    order by created_at desc
    limit 50
  ) x;

  return jsonb_build_object(
    'balance',v_balance,
    'credits_total',v_credits,
    'debits_total',v_debits,
    'currency','NGN',
    'entries',v_entries
  );
end;
$function$;

revoke all on function public.get_my_advertiser_wallet_summary() from public, anon;
grant execute on function public.get_my_advertiser_wallet_summary() to authenticated;
