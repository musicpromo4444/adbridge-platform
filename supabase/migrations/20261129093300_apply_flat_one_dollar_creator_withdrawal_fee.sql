alter table public.creator_withdrawals
 add column if not exists fee_amount numeric(18,2) not null default 0,
 add column if not exists fee_amount_usd numeric(10,2) not null default 0,
 add column if not exists net_amount numeric(18,2) not null default 0;
update public.creator_withdrawals set net_amount=round(amount-fee_amount,2) where net_amount=0 and amount>0;
alter table public.creator_withdrawals drop constraint if exists creator_withdrawals_fee_nonnegative;
alter table public.creator_withdrawals add constraint creator_withdrawals_fee_nonnegative check(fee_amount>=0 and fee_amount_usd>=0);
alter table public.creator_withdrawals drop constraint if exists creator_withdrawals_net_math;
alter table public.creator_withdrawals add constraint creator_withdrawals_net_math check(net_amount=round(amount-fee_amount,2) and net_amount>=0);

alter table public.creator_withdrawal_events
 add column if not exists fee_amount numeric(18,2) not null default 0,
 add column if not exists net_amount numeric(18,2) not null default 0;
update public.creator_withdrawal_events set net_amount=round(amount-fee_amount,2) where net_amount=0 and amount>0;

create or replace function public.get_creator_earnings_summary()
returns jsonb language plpgsql security definer set search_path to 'public','private','pg_temp'
as $function$
declare uid uuid:=auth.uid();v_released numeric:=0;v_held numeric:=0;v_pending numeric:=0;v_approved numeric:=0;v_paid_net numeric:=0;v_paid_gross numeric:=0;v_rejected numeric:=0;v_fx numeric;v_paid_count integer:=0;v_minimum numeric(10,2);v_reward_usd numeric:=0;v_reward_ngn numeric:=0;
begin
 if uid is null then raise exception 'Authentication required' using errcode='42501';end if;
 if not exists(select 1 from public.profiles where id=uid and role in ('creator','publisher')) then raise exception 'Creator account required' using errcode='42501';end if;
 select coalesce(sum(amount) filter(where status='released'),0),coalesce(sum(amount) filter(where status in ('held','pending')),0)
 into v_released,v_held from public.campaign_payments where creator_id=uid and type='creator_payment';
 select coalesce(sum(amount) filter(where status='pending'),0),coalesce(sum(amount) filter(where status='approved'),0),
        coalesce(sum(net_amount) filter(where status='paid'),0),coalesce(sum(amount) filter(where status='paid'),0),
        coalesce(sum(amount) filter(where status='rejected'),0)
 into v_pending,v_approved,v_paid_net,v_paid_gross,v_rejected from public.creator_withdrawals where creator_id=uid;
 select count(*) into v_paid_count from public.creator_withdrawals where creator_id=uid and status='paid';
 select usd_to_ngn_rate into v_fx from public.platform_payout_settings where id=1;
 select coalesce(sum(amount_usd),0) into v_reward_usd from public.creator_onboarding_rewards where creator_id=uid;
 if v_fx>0 then v_reward_ngn:=round(v_reward_usd*v_fx,2);end if;
 v_minimum:=case when v_paid_count=0 then 50.00 else 20.00 end;
 return jsonb_build_object('currency','NGN','released_earnings',v_released+v_reward_ngn,'held_earnings',v_held,
  'withdrawals_pending',v_pending,'withdrawals_approved',v_approved,'withdrawals_paid',v_paid_net,
  'withdrawals_paid_gross',v_paid_gross,'withdrawals_rejected',v_rejected,
  'available_balance',greatest(0,v_released+v_reward_ngn-v_pending-v_approved-v_paid_gross),
  'onboarding_reward_usd',v_reward_usd,'onboarding_reward_ngn',v_reward_ngn,
  'minimum_withdrawal_usd',v_minimum,'usd_to_ngn_rate',v_fx,
  'minimum_withdrawal_ngn',case when v_fx is null then null else round(v_minimum*v_fx,2) end,
  'withdrawal_fee_paid_by','creator','withdrawal_fee_usd',1.00,
  'withdrawal_fee_ngn',case when v_fx is null or v_fx<=0 then null else round(v_fx,2) end);
end;
$function$;

create or replace function public.request_creator_withdrawal(p_amount numeric)
returns jsonb language plpgsql security definer set search_path to 'public','private','pg_temp'
as $function$
declare uid uuid:=auth.uid();available numeric;reserved numeric;requested numeric:=coalesce(p_amount,0);fx numeric;usd_amount numeric(18,2);minimum_usd numeric(10,2);paid_count integer;row_id uuid;reward_usd numeric:=0;fee_usd numeric(10,2):=1.00;fee_ngn numeric(18,2);net_ngn numeric(18,2);
begin
 if uid is null then raise exception 'Authentication required' using errcode='42501';end if;
 if requested<=0 or requested='NaN'::numeric or requested='Infinity'::numeric then raise exception 'Withdrawal amount must be a finite positive number' using errcode='22023';end if;
 if not exists(select 1 from public.profiles where id=uid and role in ('creator','publisher')) then raise exception 'Creator account required' using errcode='42501';end if;
 if not exists(select 1 from public.creator_payout_methods where user_id=uid) then raise exception 'Add your payout details before requesting a withdrawal' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select usd_to_ngn_rate into fx from public.platform_payout_settings where id=1;
 if fx is null or fx<=0 then raise exception 'Withdrawals are temporarily unavailable while AdBridge configures the verified USD/NGN payout rate' using errcode='55000';end if;
 select count(*) into paid_count from public.creator_withdrawals where creator_id=uid and status='paid';
 minimum_usd:=case when paid_count=0 then 50.00 else 20.00 end;
 usd_amount:=round(requested/fx,2);
 if usd_amount<minimum_usd then raise exception 'Minimum withdrawal is $% (approximately NGN % at the current AdBridge rate)',minimum_usd,round(minimum_usd*fx,2) using errcode='22023';end if;
 fee_ngn:=round(fx*fee_usd,2);net_ngn:=round(requested-fee_ngn,2);
 if net_ngn<=0 then raise exception 'Withdrawal amount must exceed the flat $1 processing fee' using errcode='22023';end if;
 select coalesce(sum(amount),0) into available from public.campaign_payments where creator_id=uid and type='creator_payment' and status='released';
 select coalesce(sum(amount_usd),0) into reward_usd from public.creator_onboarding_rewards where creator_id=uid;
 available:=available+(reward_usd*fx);
 select coalesce(sum(amount),0) into reserved from public.creator_withdrawals where creator_id=uid and status in ('pending','approved','paid');
 if requested>greatest(0,available-reserved) then raise exception 'Withdrawal exceeds available balance' using errcode='22023';end if;
 insert into public.creator_withdrawals(creator_id,amount,status,amount_usd,fx_rate_to_usd,minimum_usd,fee_amount,fee_amount_usd,net_amount)
 values(uid,requested,'pending',usd_amount,fx,minimum_usd,fee_ngn,fee_usd,net_ngn) returning id into row_id;
 return jsonb_build_object('id',row_id,'amount',requested,'amount_usd',usd_amount,'fee_amount',fee_ngn,'fee_amount_usd',fee_usd,'net_amount',net_ngn,'net_amount_usd',round(net_ngn/fx,2),'fx_rate_to_usd',fx,'minimum_usd',minimum_usd,'status','pending','withdrawal_fee_paid_by','creator');
end;
$function$;

create or replace function public.admin_list_creator_withdrawals(p_status text default 'pending',p_limit integer default 100)
returns jsonb language plpgsql security definer set search_path to 'public','private','pg_temp'
as $function$
declare v_rows jsonb;
begin
 if private.current_user_profile_role()<>'admin' then raise exception 'administrator access required' using errcode='42501';end if;
 if p_status not in ('pending','approved','rejected','paid','all') then raise exception 'invalid withdrawal status' using errcode='22023';end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into v_rows
 from (
  select w.id,w.creator_id,w.amount,w.amount_usd,w.fx_rate_to_usd,w.minimum_usd,w.fee_amount,w.fee_amount_usd,w.net_amount,w.status,w.created_at,
   w.payment_reference,w.payment_note,w.paid_at,w.paid_by,p.display_name,p.role as account_role,
   case when pm.user_id is null then null else jsonb_build_object(
    'payout_method',pm.payout_method,'country_code',pm.country_code,'currency_code',pm.currency_code,
    'account_holder',pm.account_holder,'bank_name',pm.bank_name,'account_number',pm.account_number,
    'routing_code',pm.routing_code,'swift_bic',pm.swift_bic,'iban',pm.iban,
    'mobile_money_provider',pm.mobile_money_provider,'mobile_number',pm.mobile_number,
    'wise_email',pm.wise_email,'paypal_email',pm.paypal_email,'updated_at',pm.updated_at) end as payout_details
  from public.creator_withdrawals w join public.profiles p on p.id=w.creator_id
  left join public.creator_payout_methods pm on pm.user_id=w.creator_id
  where p_status='all' or w.status=p_status order by w.created_at desc limit greatest(1,least(coalesce(p_limit,100),250))
 ) x;
 return jsonb_build_object('ok',true,'withdrawals',v_rows);
end;
$function$;

create or replace function public.admin_list_withdrawal_events(p_withdrawal_id uuid,p_limit integer default 100)
returns jsonb language plpgsql security definer set search_path to 'public','private','pg_temp'
as $function$
declare v_rows jsonb;
begin
 if private.current_user_profile_role()<>'admin' then raise exception 'administrator access required' using errcode='42501';end if;
 if p_withdrawal_id is null then raise exception 'withdrawal id is required' using errcode='22023';end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) into v_rows
 from (select id,withdrawal_id,actor_id,previous_status,new_status,amount,fee_amount,net_amount,created_at,payment_reference,event_note
  from public.creator_withdrawal_events where withdrawal_id=p_withdrawal_id order by created_at desc limit greatest(1,least(coalesce(p_limit,100),250))) x;
 return jsonb_build_object('ok',true,'events',v_rows);
end;
$function$;

create or replace function public.admin_update_creator_withdrawal(p_withdrawal_id uuid,p_new_status text,p_payment_reference text default null,p_payment_note text default null)
returns jsonb language plpgsql security definer set search_path to 'public','private','pg_temp'
as $function$
declare v public.creator_withdrawals%rowtype;
begin
 if private.current_user_profile_role()<>'admin' then raise exception 'administrator access required' using errcode='42501';end if;
 if p_withdrawal_id is null or p_new_status not in ('approved','rejected','paid') then raise exception 'valid withdrawal and target status required' using errcode='22023';end if;
 if p_new_status='paid' and (p_payment_reference is null or length(trim(p_payment_reference))<3) then raise exception 'Enter the external transfer reference before marking this withdrawal paid' using errcode='22023';end if;
 select * into v from public.creator_withdrawals where id=p_withdrawal_id for update;
 if not found then raise exception 'withdrawal not found' using errcode='P0002';end if;
 if (v.status='pending' and p_new_status not in ('approved','rejected')) or (v.status='approved' and p_new_status<>'paid') or v.status in ('paid','rejected') then
  raise exception 'invalid withdrawal status transition' using errcode='55000';end if;
 if p_new_status='paid' and not exists(select 1 from public.creator_payout_methods m where m.user_id=v.creator_id) then raise exception 'A payout destination must be saved before marking a withdrawal paid' using errcode='55000';end if;
 update public.creator_withdrawals set status=p_new_status,
  payment_reference=case when p_new_status='paid' then trim(p_payment_reference) else payment_reference end,
  payment_note=case when p_new_status='paid' then nullif(trim(p_payment_note),'') else payment_note end,
  paid_at=case when p_new_status='paid' then now() else paid_at end,
  paid_by=case when p_new_status='paid' then auth.uid() else paid_by end
 where id=p_withdrawal_id;
 return jsonb_build_object('ok',true,'withdrawal_id',p_withdrawal_id,'previous_status',v.status,'status',p_new_status,'gross_amount',v.amount,'fee_amount',v.fee_amount,'net_amount',v.net_amount);
end;
$function$;

create or replace function public.notify_creator_withdrawal_status()
returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
 if new.status is distinct from old.status and new.status in ('paid','rejected','approved') then
  insert into public.notifications(user_id,title,body,kind,link)
  values(new.creator_id,
   case new.status when 'paid' then 'Withdrawal paid' when 'approved' then 'Withdrawal approved' else 'Withdrawal request declined' end,
   case new.status
    when 'paid' then 'Your net withdrawal payout of ₦'||to_char(new.net_amount,'FM999,999,999,990.00')||' has been paid. Gross request: ₦'||to_char(new.amount,'FM999,999,999,990.00')||'; flat $1 fee: ₦'||to_char(new.fee_amount,'FM999,999,999,990.00')||'.'
    when 'approved' then 'Your withdrawal request of ₦'||to_char(new.amount,'FM999,999,999,990.00')||' was approved. The flat $1 fee is ₦'||to_char(new.fee_amount,'FM999,999,999,990.00')||'; net transfer: ₦'||to_char(new.net_amount,'FM999,999,999,990.00')||'.'
    else 'Your withdrawal request of ₦'||to_char(new.amount,'FM999,999,999,990.00')||' was declined. Review the payment note for details.'
   end,'withdrawal','/creator/earnings');
 end if;
 return new;
end;
$function$;

create or replace function public.log_creator_withdrawal_status_change()
returns trigger language plpgsql security definer set search_path to 'public','pg_temp'
as $function$
begin
 if new.status is distinct from old.status then
  insert into public.creator_withdrawal_events(withdrawal_id,actor_id,previous_status,new_status,amount,fee_amount,net_amount)
  values(new.id,auth.uid(),old.status,new.status,new.amount,new.fee_amount,new.net_amount);
 end if;
 return new;
end;
$function$;
create or replace function public.log_creator_withdrawal_status_change()
returns trigger language plpgsql security definer set search_path to 'public','pg_temp'
as $function$
begin
 if new.status is distinct from old.status then
  insert into public.creator_withdrawal_events(withdrawal_id,actor_id,previous_status,new_status,amount,fee_amount,net_amount,payment_reference,event_note)
  values(new.id,auth.uid(),old.status,new.status,new.amount,new.fee_amount,new.net_amount,new.payment_reference,new.payment_note);
 end if;
 return new;
end;
$function$;

create or replace function private.notify_creator_withdrawal_status()
returns trigger language plpgsql security definer set search_path to 'public','private','pg_temp'
as $function$
declare v_user uuid;v_title text;v_message text;
begin
 select creator_id into v_user from public.creator_withdrawals where id=new.withdrawal_id;
 if v_user is null then return new;end if;
 if new.new_status='approved' then
  v_title:='Withdrawal approved';
  v_message:='Your gross withdrawal request of ₦'||to_char(new.amount,'FM999,999,999,990.00')||' was approved. Flat $1 fee: ₦'||to_char(new.fee_amount,'FM999,999,999,990.00')||'; net transfer: ₦'||to_char(new.net_amount,'FM999,999,999,990.00')||'.';
 elsif new.new_status='rejected' then
  v_title:='Withdrawal request rejected';
  v_message:=coalesce(nullif(new.event_note,''),'Your withdrawal request was rejected. Contact AdBridge support if you need clarification.');
 elsif new.new_status='paid' then
  v_title:='Withdrawal paid';
  v_message:='Your net payout of ₦'||to_char(new.net_amount,'FM999,999,999,990.00')||' has been marked as paid. Gross request: ₦'||to_char(new.amount,'FM999,999,999,990.00')||'; flat $1 fee: ₦'||to_char(new.fee_amount,'FM999,999,999,990.00')||'. Transfer reference: '||coalesce(new.payment_reference,'not supplied')||'.';
 else
  v_title:='Withdrawal update';v_message:='Your withdrawal status changed to '||new.new_status||'.';
 end if;
 insert into public.creator_withdrawal_notifications(user_id,withdrawal_id,event_id,status,title,message)
 values(v_user,new.withdrawal_id,new.id,new.new_status,v_title,v_message) on conflict(event_id) do nothing;
 return new;
end;
$function$;