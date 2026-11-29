create table if not exists public.creator_onboarding_rewards (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null unique references public.profiles(id) on delete cascade,
  verification_submission_id uuid not null unique references public.creator_verification_submissions(id),
  amount_usd numeric(10,2) not null default 1.00 check (amount_usd = 1.00),
  fx_rate_at_award numeric(18,6),
  amount_ngn numeric(18,2),
  created_at timestamptz not null default now()
);
alter table public.creator_onboarding_rewards enable row level security;
revoke all on public.creator_onboarding_rewards from anon, authenticated;
comment on table public.creator_onboarding_rewards is 'One-time USD 1 creator reward issued only after approval of the first genuine AdBridge onboarding promotion.';

create or replace function public.admin_review_creator_verification(p_submission_id uuid,p_status text,p_admin_note text default null)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare v_submission public.creator_verification_submissions%rowtype;v_note text:=nullif(trim(coalesce(p_admin_note,'')),'');v_fx numeric;
begin
 if private.current_user_profile_role()<>'admin' then raise exception 'administrator access required' using errcode='42501';end if;
 if p_status not in ('approved','rejected') then raise exception 'invalid review status' using errcode='22023';end if;
 if p_status='rejected' and v_note is null then raise exception 'a rejection note is required' using errcode='22023';end if;
 select * into v_submission from public.creator_verification_submissions where id=p_submission_id for update;
 if not found then raise exception 'verification submission not found' using errcode='P0002';end if;
 if v_submission.status<>'pending' then raise exception 'this submission has already been reviewed' using errcode='22023';end if;
 update public.creator_verification_submissions set status=p_status,admin_note=v_note,reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=p_submission_id;
 if p_status='approved' then
  update public.profiles set verified=true where id=v_submission.creator_id and role='creator';
  if not found then raise exception 'creator profile not found';end if;
  select usd_to_ngn_rate into v_fx from public.platform_payout_settings where id=1;
  insert into public.creator_onboarding_rewards(creator_id,verification_submission_id,amount_usd,fx_rate_at_award,amount_ngn)
  values(v_submission.creator_id,v_submission.id,1.00,v_fx,case when v_fx>0 then round(v_fx,2) else null end)
  on conflict(creator_id) do nothing;
  insert into public.notifications(user_id,title,body,kind,link)
  values(v_submission.creator_id,'Creator verified — you earned $1!',
   'Your AdBridge promotional post was approved. Your creator account is now verified and your one-time $1 onboarding reward has been added to your earnings. It counts toward your normal withdrawal minimum.',
   'creator_verification','/creator/earnings');
 else
  insert into public.notifications(user_id,title,body,kind,link)
  values(v_submission.creator_id,'Creator verification needs attention','Your AdBridge promotional post was not approved. '||v_note,'creator_verification','/creator/verification');
 end if;
 return jsonb_build_object('ok',true,'submission_id',p_submission_id,'status',p_status,'creator_verified',p_status='approved','onboarding_reward_usd',case when p_status='approved' then 1.00 else 0 end);
end;
$function$;

create or replace function public.get_creator_earnings_summary()
returns jsonb language plpgsql security definer set search_path to 'public','private','pg_temp'
as $function$
declare uid uuid:=auth.uid();v_released numeric:=0;v_held numeric:=0;v_pending numeric:=0;v_approved numeric:=0;v_paid numeric:=0;v_rejected numeric:=0;v_fx numeric;v_paid_count integer:=0;v_minimum numeric(10,2);v_reward_usd numeric:=0;v_reward_ngn numeric:=0;
begin
 if uid is null then raise exception 'Authentication required' using errcode='42501';end if;
 if not exists(select 1 from public.profiles where id=uid and role in ('creator','publisher')) then raise exception 'Creator or publisher account required' using errcode='42501';end if;
 select coalesce(sum(amount) filter(where status='released'),0),coalesce(sum(amount) filter(where status in ('held','pending')),0) into v_released,v_held from public.campaign_payments where creator_id=uid and type='creator_payment';
 select coalesce(sum(amount) filter(where status='pending'),0),coalesce(sum(amount) filter(where status='approved'),0),coalesce(sum(amount) filter(where status='paid'),0),coalesce(sum(amount) filter(where status='rejected'),0) into v_pending,v_approved,v_paid,v_rejected from public.creator_withdrawals where creator_id=uid;
 select count(*) into v_paid_count from public.creator_withdrawals where creator_id=uid and status='paid';
 select usd_to_ngn_rate into v_fx from public.platform_payout_settings where id=1;
 select coalesce(sum(amount_usd),0) into v_reward_usd from public.creator_onboarding_rewards where creator_id=uid;
 if v_fx>0 then v_reward_ngn:=round(v_reward_usd*v_fx,2);end if;
 v_minimum:=case when v_paid_count=0 then 50.00 else 20.00 end;
 return jsonb_build_object('currency','NGN','released_earnings',v_released+v_reward_ngn,'held_earnings',v_held,'withdrawals_pending',v_pending,'withdrawals_approved',v_approved,'withdrawals_paid',v_paid,'withdrawals_rejected',v_rejected,'available_balance',greatest(0,v_released+v_reward_ngn-v_pending-v_approved-v_paid),'onboarding_reward_usd',v_reward_usd,'onboarding_reward_ngn',v_reward_ngn,'minimum_withdrawal_usd',v_minimum,'usd_to_ngn_rate',v_fx,'minimum_withdrawal_ngn',case when v_fx is null then null else round(v_minimum*v_fx,2) end,'withdrawal_fee_paid_by','AdBridge');
end;
$function$;

create or replace function public.request_creator_withdrawal(p_amount numeric)
returns jsonb language plpgsql security definer set search_path to 'public','private','pg_temp'
as $function$
declare uid uuid:=auth.uid();available numeric;reserved numeric;requested numeric:=coalesce(p_amount,0);fx numeric;usd_amount numeric(18,2);minimum_usd numeric(10,2);paid_count integer;row_id uuid;reward_usd numeric:=0;
begin
 if uid is null then raise exception 'Authentication required' using errcode='42501';end if;
 if requested<=0 or requested='NaN'::numeric or requested='Infinity'::numeric then raise exception 'Withdrawal amount must be a finite positive number' using errcode='22023';end if;
 if not exists(select 1 from public.profiles where id=uid and role in ('creator','publisher')) then raise exception 'Creator or publisher account required' using errcode='42501';end if;
 if not exists(select 1 from public.creator_payout_methods where user_id=uid) then raise exception 'Add your payout details before requesting a withdrawal' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select usd_to_ngn_rate into fx from public.platform_payout_settings where id=1;
 if fx is null or fx<=0 then raise exception 'Withdrawals are temporarily unavailable while AdBridge configures the verified USD/NGN payout rate' using errcode='55000';end if;
 select count(*) into paid_count from public.creator_withdrawals where creator_id=uid and status='paid';
 minimum_usd:=case when paid_count=0 then 50.00 else 20.00 end;
 usd_amount:=round(requested/fx,2);
 if usd_amount<minimum_usd then raise exception 'Minimum withdrawal is $% (approximately NGN % at the current AdBridge rate)',minimum_usd,round(minimum_usd*fx,2) using errcode='22023';end if;
 select coalesce(sum(amount),0) into available from public.campaign_payments where creator_id=uid and type='creator_payment' and status='released';
 select coalesce(sum(amount_usd),0) into reward_usd from public.creator_onboarding_rewards where creator_id=uid;
 available:=available+(reward_usd*fx);
 select coalesce(sum(amount),0) into reserved from public.creator_withdrawals where creator_id=uid and status in ('pending','approved','paid');
 if requested>greatest(0,available-reserved) then raise exception 'Withdrawal exceeds available balance' using errcode='22023';end if;
 insert into public.creator_withdrawals(creator_id,amount,status,amount_usd,fx_rate_to_usd,minimum_usd) values(uid,requested,'pending',usd_amount,fx,minimum_usd) returning id into row_id;
 return jsonb_build_object('id',row_id,'amount',requested,'amount_usd',usd_amount,'fx_rate_to_usd',fx,'minimum_usd',minimum_usd,'status','pending','withdrawal_fee_paid_by','AdBridge');
end;
$function$;