create or replace function public.pay_campaign_from_wallet(
  p_campaign_id uuid,
  p_expected_quote jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, private, storage, pg_temp
as $function$
declare
  v_user uuid := auth.uid();
  v_campaign public.campaigns%rowtype;
  v_rate numeric(5,2);
  v_setting_rate numeric(5,2);
  v_gross numeric(18,2);
  v_fee numeric(18,2);
  v_net numeric(18,2);
  v_balance numeric(18,2);
  v_reference text;
  v_existing_provider text;
begin
  if v_user is null or private.current_user_profile_role() <> 'advertiser' then
    raise exception 'Advertiser access required' using errcode='42501';
  end if;
  if p_campaign_id is null or p_expected_quote is null then
    raise exception 'Campaign and reviewed funding quote are required' using errcode='22023';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_user::text));
  select * into v_campaign
  from public.campaigns
  where id=p_campaign_id and advertiser_id=v_user
  for update;
  if not found then raise exception 'Campaign not found' using errcode='P0002'; end if;

  select provider into v_existing_provider
  from public.campaign_payments
  where campaign_id=p_campaign_id and type='funding' and status in ('held','released')
  order by created_at desc limit 1;

  if v_campaign.status='funded' and v_existing_provider='advertiser_wallet' then
    select coalesce(sum(case when entry_type='credit' then amount else -amount end),0)::numeric(18,2)
      into v_balance
    from public.advertiser_wallet_transactions where advertiser_id=v_user;
    return jsonb_build_object('ok',true,'duplicate',true,'funded_amount',v_campaign.funded_amount,
      'platform_commission_rate',v_campaign.platform_commission_rate,'platform_fee_amount',v_campaign.platform_fee_amount,
      'net_delivery_budget',v_campaign.net_delivery_budget,'wallet_balance',greatest(v_balance,0));
  end if;

  if v_campaign.status<>'draft' or coalesce(v_campaign.funded_amount,0)>0 then
    raise exception 'Only an unfunded campaign draft can be paid from the wallet' using errcode='55000';
  end if;
  if exists(select 1 from public.campaign_payments where campaign_id=p_campaign_id and type='funding' and status='pending') then
    raise exception 'A Paystack checkout is already pending for this campaign. Complete or reconcile it before using the wallet.' using errcode='55000';
  end if;
  if v_existing_provider is not null then
    raise exception 'This campaign already has a recorded funding payment' using errcode='55000';
  end if;
  if not exists(select 1 from public.campaign_assets where campaign_id=p_campaign_id and asset_url is not null) then
    raise exception 'Upload at least one campaign image, video or PDF before funding' using errcode='22023';
  end if;
  if not exists(select 1 from public.campaign_destination_urls where campaign_id=p_campaign_id and target_url is not null) then
    raise exception 'Add a campaign destination URL before funding' using errcode='22023';
  end if;

  if exists (
    select 1 from public.campaign_platforms cp
    where cp.campaign_id=p_campaign_id and cp.enabled
      and cp.platform in ('website','web_app','android_app','ios_app','all')
  ) and lower(coalesce(v_campaign.payment_method,'')) not in ('cpm','views','cpc','cpi','cpa','link_traffic','actions') then
    raise exception 'Website and app placements require a performance payment model such as CPM, CPC, CPI or CPA' using errcode='22023';
  end if;
  if lower(coalesce(v_campaign.payment_method,'')) in ('cpm','views','cpc','link_traffic','cpi','install','cpa','actions')
     and exists (
       select 1 from public.campaign_platforms cp
       where cp.campaign_id=p_campaign_id and cp.enabled
         and cp.platform not in ('website','web_app','android_app','ios_app')
     ) then
    raise exception 'Country-targeted performance campaigns require website or app placements because social platform metrics cannot verify viewer country' using errcode='22023';
  end if;

  v_gross:=round(coalesce(v_campaign.max_budget,0),2);
  if v_gross<=0 then raise exception 'Campaign budget must be greater than zero' using errcode='22023'; end if;
  select platform_commission into v_setting_rate from public.platform_settings where id=1;
  v_rate:=least(100,greatest(0,coalesce(v_campaign.platform_commission_rate,v_setting_rate,10)));
  v_fee:=round(v_gross*v_rate/100,2);
  v_net:=round(v_gross-v_fee,2);
  if v_net<=0 then raise exception 'This commission rate leaves no delivery budget' using errcode='22023'; end if;

  if round(coalesce((p_expected_quote->>'gross_amount')::numeric,-1),2)<>v_gross
     or round(coalesce((p_expected_quote->>'platform_commission_rate')::numeric,-1),2)<>v_rate
     or round(coalesce((p_expected_quote->>'platform_fee_amount')::numeric,-1),2)<>v_fee
     or round(coalesce((p_expected_quote->>'net_delivery_budget')::numeric,-1),2)<>v_net then
    return jsonb_build_object('ok',false,'terms_changed',true,'gross_amount',v_gross,
      'platform_commission_rate',v_rate,'platform_fee_amount',v_fee,'net_delivery_budget',v_net);
  end if;

  select coalesce(sum(case when entry_type='credit' then amount else -amount end),0)::numeric(18,2)
    into v_balance
  from public.advertiser_wallet_transactions
  where advertiser_id=v_user;
  v_balance:=greatest(v_balance,0);
  if v_balance<v_gross then
    return jsonb_build_object('ok',false,'insufficient_balance',true,'wallet_balance',v_balance,'required_amount',v_gross);
  end if;

  v_reference:='campaign_funding:'||p_campaign_id::text;
  insert into public.advertiser_wallet_transactions(
    advertiser_id,campaign_id,entry_type,reason,amount,currency,reference,description
  ) values (
    v_user,p_campaign_id,'debit','campaign_funding',v_gross,'NGN',v_reference,
    'Campaign funding paid from advertiser wallet'
  );

  insert into public.campaign_payments(
    campaign_id,amount,type,status,provider,provider_reference
  ) values (
    p_campaign_id,v_gross,'funding','held','advertiser_wallet','wallet_funding:'||p_campaign_id::text
  );

  if v_fee>0 then
    insert into public.campaign_payments(campaign_id,amount,type,status,provider)
    values(p_campaign_id,v_fee,'platform_fee','held','AdBridge platform commission');
  end if;

  update public.campaigns
  set status='funded',funded_amount=v_gross,platform_commission_rate=v_rate,
      platform_fee_amount=v_fee,net_delivery_budget=v_net,updated_at=now()
  where id=p_campaign_id;

  return jsonb_build_object('ok',true,'duplicate',false,'funded_amount',v_gross,
    'platform_commission_rate',v_rate,'platform_fee_amount',v_fee,'net_delivery_budget',v_net,
    'wallet_balance',round(v_balance-v_gross,2),'provider','advertiser_wallet');
end;
$function$;

revoke all on function public.pay_campaign_from_wallet(uuid,jsonb) from public;
grant execute on function public.pay_campaign_from_wallet(uuid,jsonb) to authenticated;

create or replace function public.process_wallet_campaign_refund_internal(p_refund_payment_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, private, pg_temp
as $function$
declare
  v_refund public.campaign_payments%rowtype;
  v_campaign public.campaigns%rowtype;
  v_funding numeric(18,2);
  v_balance numeric(18,2);
  v_reference text;
begin
  if coalesce(auth.role(),'') <> 'service_role' then
    raise exception 'Service role required' using errcode='42501';
  end if;
  select * into v_refund from public.campaign_payments where id=p_refund_payment_id for update;
  if not found or v_refund.type<>'refund' then
    raise exception 'Campaign refund request not found' using errcode='P0002';
  end if;
  if v_refund.status='refunded' and v_refund.provider='advertiser_wallet_refund' then
    return jsonb_build_object('ok',true,'duplicate',true,'refund_amount',v_refund.amount);
  end if;
  if v_refund.status<>'pending' then
    raise exception 'Only pending campaign refunds can be credited to the wallet' using errcode='55000';
  end if;
  select * into v_campaign from public.campaigns where id=v_refund.campaign_id for update;
  if not found or v_campaign.status<>'closed' then
    raise exception 'Campaign must be closed before refund settlement' using errcode='55000';
  end if;
  select coalesce(sum(amount),0)::numeric(18,2) into v_funding
  from public.campaign_payments
  where campaign_id=v_refund.campaign_id and type='funding'
    and provider='advertiser_wallet' and status in ('held','released');
  if v_funding<=0 or v_refund.amount>v_funding then
    raise exception 'Wallet refund exceeds eligible wallet funding' using errcode='55000';
  end if;

  v_reference:='campaign_refund:'||v_refund.id::text;
  if not exists(select 1 from public.advertiser_wallet_transactions where reference=v_reference) then
    insert into public.advertiser_wallet_transactions(
      advertiser_id,campaign_id,entry_type,reason,amount,currency,reference,description
    ) values (
      v_campaign.advertiser_id,v_campaign.id,'credit','refund',v_refund.amount,'NGN',v_reference,
      'Campaign refund returned to advertiser wallet'
    );
  end if;
  update public.campaign_payments
  set status='refunded',provider='advertiser_wallet_refund',provider_reference='wallet_refund:'||v_refund.id::text
  where id=v_refund.id and status='pending';

  select coalesce(sum(case when entry_type='credit' then amount else -amount end),0)::numeric(18,2)
    into v_balance
  from public.advertiser_wallet_transactions where advertiser_id=v_campaign.advertiser_id;
  return jsonb_build_object('ok',true,'duplicate',false,'refund_amount',v_refund.amount,'wallet_balance',greatest(v_balance,0));
end;
$function$;

revoke all on function public.process_wallet_campaign_refund_internal(uuid) from public;
grant execute on function public.process_wallet_campaign_refund_internal(uuid) to service_role;