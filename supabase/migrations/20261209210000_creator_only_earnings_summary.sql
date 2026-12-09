create or replace function public.get_creator_earnings_summary()
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare
  uid uuid := auth.uid();
  v_released numeric := 0;
  v_held numeric := 0;
  v_pending numeric := 0;
  v_approved numeric := 0;
  v_paid_net numeric := 0;
  v_paid_gross numeric := 0;
  v_rejected numeric := 0;
  v_fx numeric;
  v_paid_count integer := 0;
  v_minimum numeric(10,2);
  v_reward_usd numeric := 0;
  v_reward_ngn numeric := 0;
begin
  if uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.profiles where id = uid and role = 'creator'
  ) then
    raise exception 'Creator account required' using errcode = '42501';
  end if;

  select
    coalesce(sum(amount) filter (where status = 'released'), 0),
    coalesce(sum(amount) filter (where status in ('held','pending')), 0)
  into v_released, v_held
  from public.campaign_payments
  where creator_id = uid and type = 'creator_payment';

  select
    coalesce(sum(amount) filter (where status = 'pending'), 0),
    coalesce(sum(amount) filter (where status = 'approved'), 0),
    coalesce(sum(net_amount) filter (where status = 'paid'), 0),
    coalesce(sum(amount) filter (where status = 'paid'), 0),
    coalesce(sum(amount) filter (where status = 'rejected'), 0)
  into v_pending, v_approved, v_paid_net, v_paid_gross, v_rejected
  from public.creator_withdrawals
  where creator_id = uid;

  select count(*) into v_paid_count
  from public.creator_withdrawals
  where creator_id = uid and status = 'paid';

  select usd_to_ngn_rate into v_fx
  from public.platform_payout_settings where id = 1;

  select coalesce(sum(amount_usd), 0) into v_reward_usd
  from public.creator_onboarding_rewards where creator_id = uid;

  if v_fx > 0 then
    v_reward_ngn := round(v_reward_usd * v_fx, 2);
  end if;

  v_minimum := case when v_paid_count = 0 then 50.00 else 20.00 end;

  return jsonb_build_object(
    'currency', 'NGN',
    'released_earnings', v_released + v_reward_ngn,
    'held_earnings', v_held,
    'withdrawals_pending', v_pending,
    'withdrawals_approved', v_approved,
    'withdrawals_paid', v_paid_net,
    'withdrawals_paid_gross', v_paid_gross,
    'withdrawals_rejected', v_rejected,
    'available_balance', greatest(0, v_released + v_reward_ngn - v_pending - v_approved - v_paid_gross),
    'onboarding_reward_usd', v_reward_usd,
    'onboarding_reward_ngn', v_reward_ngn,
    'minimum_withdrawal_usd', v_minimum,
    'usd_to_ngn_rate', v_fx,
    'minimum_withdrawal_ngn', case when v_fx is null then null else round(v_minimum * v_fx, 2) end,
    'withdrawal_fee_paid_by', 'creator',
    'withdrawal_fee_usd', 1.00,
    'withdrawal_fee_ngn', case when v_fx is null or v_fx <= 0 then null else round(v_fx, 2) end
  );
end;
$function$;
