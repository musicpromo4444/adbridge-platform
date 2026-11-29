do $$
begin
 if to_regprocedure('public.admin_financial_reconciliation_base()') is null
    and to_regprocedure('public.admin_financial_reconciliation()') is not null then
  alter function public.admin_financial_reconciliation() rename to admin_financial_reconciliation_base;
 end if;
end $$;

create or replace function public.admin_financial_reconciliation()
returns jsonb language plpgsql security definer set search_path to 'public','private','pg_temp'
as $function$
declare v_result jsonb;v_fx numeric:=0;v_reward_usd numeric:=0;v_reward_ngn numeric:=0;v_withdrawal_issues jsonb;
begin
 if private.current_user_profile_role()<>'admin' then raise exception 'administrator access required' using errcode='42501';end if;
 v_result:=public.admin_financial_reconciliation_base();
 select coalesce(usd_to_ngn_rate,0) into v_fx from public.platform_payout_settings where id=1;
 select coalesce(sum(amount_usd),0),coalesce(sum(amount_usd*coalesce(v_fx,0)),0) into v_reward_usd,v_reward_ngn from public.creator_onboarding_rewards;
 with earnings as (
  select creator_id user_id,coalesce(sum(amount),0)::numeric(18,2) released_earnings from public.campaign_payments where type='creator_payment' and status='released' group by creator_id
  union all
  select creator_id,coalesce(sum(amount_usd*coalesce(v_fx,0)),0)::numeric(18,2) from public.creator_onboarding_rewards group by creator_id
 ),combined_earnings as (
  select user_id,sum(released_earnings)::numeric(18,2) released_earnings from earnings group by user_id
 ),reservations as (
  select creator_id user_id,coalesce(sum(amount) filter(where status in ('pending','approved','paid')),0)::numeric(18,2) reserved_withdrawals,count(*) filter(where status in ('pending','approved','paid'))::bigint withdrawal_count from public.creator_withdrawals group by creator_id
 )
 select coalesce(jsonb_agg(jsonb_build_object('user_id',coalesce(e.user_id,r.user_id),'display_name',p.display_name,'account_role',p.role,'released_earnings',coalesce(e.released_earnings,0),'reserved_withdrawals',coalesce(r.reserved_withdrawals,0),'over_reserved_amount',round(coalesce(r.reserved_withdrawals,0)-coalesce(e.released_earnings,0),2),'withdrawal_count',coalesce(r.withdrawal_count,0)) order by p.display_name) filter(where coalesce(r.reserved_withdrawals,0)>coalesce(e.released_earnings,0)+0.01 or p.id is null),'[]'::jsonb)
 into v_withdrawal_issues from combined_earnings e full join reservations r on r.user_id=e.user_id left join public.profiles p on p.id=coalesce(e.user_id,r.user_id);
 v_result:=jsonb_set(v_result,'{totals}',coalesce(v_result->'totals','{}'::jsonb)||jsonb_build_object('onboarding_rewards_usd',v_reward_usd,'onboarding_rewards_ngn',v_reward_ngn),true);
 v_result:=jsonb_set(v_result,'{withdrawal_issues}',coalesce(v_withdrawal_issues,'[]'::jsonb),true);
 v_result:=jsonb_set(v_result,'{issue_count}',to_jsonb(jsonb_array_length(coalesce(v_result->'issues','[]'::jsonb))+jsonb_array_length(coalesce(v_withdrawal_issues,'[]'::jsonb))),true);
 return v_result;
end;
$function$;
revoke all on function public.admin_financial_reconciliation_base() from public,anon,authenticated;
revoke all on function public.admin_financial_reconciliation() from public,anon;
grant execute on function public.admin_financial_reconciliation() to authenticated;