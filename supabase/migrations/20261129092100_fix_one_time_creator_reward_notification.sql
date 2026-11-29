create or replace function public.admin_review_creator_verification(p_submission_id uuid,p_status text,p_admin_note text default null)
returns jsonb language plpgsql security definer set search_path to ''
as $function$
declare
 v_submission public.creator_verification_submissions%rowtype;v_note text:=nullif(trim(coalesce(p_admin_note,'')),'');v_fx numeric;v_reward_id uuid;v_reward_credited boolean:=false;
begin
 if private.current_user_profile_role()<>'admin' then raise exception 'administrator access required' using errcode='42501';end if;
 if p_status is null or p_status not in ('approved','rejected') then raise exception 'invalid review status' using errcode='22023';end if;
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
  on conflict(creator_id) do nothing returning id into v_reward_id;
  v_reward_credited:=v_reward_id is not null;
  if v_reward_credited then
   insert into public.notifications(user_id,title,body,kind,link)
   values(v_submission.creator_id,'Creator verified — you earned $1!','Your first AdBridge promotional post was approved. Your creator account is verified and your one-time $1 welcome reward has been added to your earnings. It counts toward your normal withdrawal minimum.','creator_verification','/creator/earnings');
  else
   insert into public.notifications(user_id,title,body,kind,link)
   values(v_submission.creator_id,'Additional Creator promotion approved','Your AdBridge promotional post was approved. Your creator account remains verified. The one-time $1 welcome reward was already credited previously, so no duplicate reward was added.','creator_verification','/creator/verification');
  end if;
 else
  insert into public.notifications(user_id,title,body,kind,link)
  values(v_submission.creator_id,'Creator verification needs attention','Your AdBridge promotional post was not approved. '||v_note,'creator_verification','/creator/verification');
 end if;
 return jsonb_build_object('ok',true,'submission_id',p_submission_id,'status',p_status,'creator_verified',p_status='approved','onboarding_reward_credited',v_reward_credited,'onboarding_reward_usd',case when v_reward_credited then 1.00 else 0 end);
end;
$function$;