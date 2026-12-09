create or replace function public.advertiser_request_submission_changes(
 p_submission_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path to 'public','private','pg_temp'
as $function$
declare
 v_actor uuid := auth.uid();
 v_submission public.submissions%rowtype;
 v_advertiser_id uuid;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='42501'; end if;
 if private.current_user_profile_role() not in ('advertiser','admin') then raise exception 'Advertiser or administrator access required' using errcode='42501'; end if;
 select s.* into v_submission from public.submissions s where s.id=p_submission_id for update;
 if not found then raise exception 'Submission not found' using errcode='P0002'; end if;
 select c.advertiser_id into v_advertiser_id from public.campaigns c where c.id=v_submission.campaign_id for share;
 if not found then raise exception 'Campaign not found' using errcode='P0002'; end if;
 if private.current_user_profile_role()<>'admin' and v_advertiser_id<>v_actor then raise exception 'You do not own this campaign' using errcode='42501'; end if;
 if v_submission.status<>'waiting' then raise exception 'This submission is no longer waiting for review' using errcode='55000'; end if;
 update public.submissions set status='changes_requested',reviewed_at=now() where id=p_submission_id;
 if v_submission.creator_campaign_id is not null then
  update public.creator_campaigns set status='changes_requested' where id=v_submission.creator_campaign_id and creator_id=v_submission.creator_id;
 end if;
 return jsonb_build_object('success',true,'status','changes_requested','submission_id',p_submission_id);
end;
$function$;
revoke all on function public.advertiser_request_submission_changes(uuid) from public, anon;
grant execute on function public.advertiser_request_submission_changes(uuid) to authenticated;