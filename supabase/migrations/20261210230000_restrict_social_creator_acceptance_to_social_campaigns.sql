CREATE OR REPLACE FUNCTION adbridge_private.accept_creator_campaign(p_campaign_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_creator_id uuid := (select auth.uid());
  v_creator_role text;
  v_creator_verified boolean := false;
  v_creator_country text;
  v_campaign_country text;
  v_verification_required boolean := false;
  v_campaign_status text;
  v_advertiser_id uuid;
  v_existing_job_id uuid;
  v_existing_job_status text;
  v_required_test_id uuid;
  v_job_id uuid;
  v_job_status text;
begin
  if v_creator_id is null then
    raise exception using errcode = '28000', message = 'Sign in before accepting a campaign.';
  end if;

  if p_campaign_id is null then
    raise exception using errcode = '22023', message = 'Choose a campaign before accepting it.';
  end if;

  select p.role, coalesce(p.verified, false), p.country_code
    into v_creator_role, v_creator_verified, v_creator_country
    from public.profiles p
   where p.id = v_creator_id
   for share;

  if not found or v_creator_role <> 'creator' then
    raise exception using errcode = '42501', message = 'A creator account is required to accept campaigns.';
  end if;

  select c.status, c.advertiser_id, c.target_country
    into v_campaign_status, v_advertiser_id, v_campaign_country
    from public.campaigns c
   where c.id = p_campaign_id
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Campaign not found.';
  end if;

  -- Preserve safe retries for an already accepted creator job.
  select j.id, j.status
    into v_existing_job_id, v_existing_job_status
    from public.creator_campaigns j
   where j.campaign_id = p_campaign_id
     and j.creator_id = v_creator_id
   for update;

  if found then
    return pg_catalog.jsonb_build_object(
      'success', true, 'already_accepted', true,
      'job_id', v_existing_job_id, 'status', v_existing_job_status
    );
  end if;

  if coalesce(v_campaign_status, '') <> 'active' then
    raise exception using errcode = 'P0001', message = 'This campaign is not accepting new creators.';
  end if;

  if v_campaign_country is not null
     and v_creator_country is distinct from v_campaign_country then
    raise exception using
      errcode = '42501',
      message = 'This campaign is targeted to another country. Update your Creator profile country to see eligible campaigns.';
  end if;

  -- Social acceptance is separate from verified website and app placement applications.
  if not exists (
    select 1 from public.campaign_platforms cp
    where cp.campaign_id = p_campaign_id
      and cp.enabled = true
      and cp.platform in ('all','instagram','tiktok','youtube','facebook','x','snapchat','linkedin')
  ) then
    raise exception using errcode = '42501', message = 'This campaign does not target a social platform available through Creator campaigns.';
  end if;

  if not exists (
    select 1 from public.campaign_formats cf
    where cf.campaign_id = p_campaign_id
      and cf.status = 'ready'
      and cf.format in ('social_post','social_story','social_reel','social_video')
  ) then
    raise exception using errcode = '42501', message = 'This campaign has no ready social delivery format. Use the website and app placement workflow if applicable.';
  end if;

  select coalesce(s.require_creator_verification, false)
    into v_verification_required
    from public.platform_settings s
   where s.id = 1;

  if coalesce(v_verification_required, false) and not v_creator_verified then
    raise exception using errcode = '42501', message = 'This campaign requires an AdBridge-verified creator account.';
  end if;

  select t.id
    into v_required_test_id
    from public.campaign_tests t
   where t.campaign_id = p_campaign_id
     and t.required is true
   order by t.created_at desc
   limit 1;

  if v_required_test_id is not null
     and not exists (
       select 1
         from public.creator_campaign_test_acknowledgements a
        where a.campaign_test_id = v_required_test_id
          and a.creator_id = v_creator_id
     ) then
    raise exception using
      errcode = 'P0001',
      message = 'Complete the required campaign acknowledgement before accepting this campaign.';
  end if;

  insert into public.creator_campaigns (campaign_id, creator_id, status)
  values (p_campaign_id, v_creator_id, 'accepted')
  on conflict (campaign_id, creator_id) do nothing
  returning id, status into v_job_id, v_job_status;

  if v_job_id is null then
    select j.id, j.status
      into v_job_id, v_job_status
      from public.creator_campaigns j
     where j.campaign_id = p_campaign_id
       and j.creator_id = v_creator_id;

    if not found then
      raise exception using errcode = 'P0001', message = 'Campaign acceptance could not be confirmed. Please retry.';
    end if;

    return pg_catalog.jsonb_build_object(
      'success', true, 'already_accepted', true,
      'job_id', v_job_id, 'status', v_job_status
    );
  end if;

  if v_advertiser_id is not null and v_advertiser_id <> v_creator_id then
    insert into public.notifications (user_id, title, body, kind, link)
    values (
      v_advertiser_id,
      'A creator joined your campaign',
      'A creator accepted one of your campaigns. Review campaign activity in AdBridge.',
      'campaign_joined',
      '/advertiser/campaigns'
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'success', true, 'already_accepted', false,
    'job_id', v_job_id, 'status', v_job_status
  );
end;
$function$
;

drop policy if exists "creator_campaigns own insert" on public.creator_campaigns;

create policy "creator_campaigns own insert"
on public.creator_campaigns
for insert
to authenticated
with check (
  creator_id = (select auth.uid())
  and status = 'accepted'
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'creator'
      and (
        not coalesce((select ps.require_creator_verification from public.platform_settings ps where ps.id = 1), false)
        or p.verified = true
      )
  )
  and exists (
    select 1 from public.campaigns c
    join public.profiles p on p.id = (select auth.uid())
    where c.id = creator_campaigns.campaign_id
      and c.status = 'active'
      and (c.target_country is null or c.target_country = p.country_code)
      and exists (
        select 1 from public.campaign_platforms cp
        where cp.campaign_id = c.id
          and cp.enabled = true
          and cp.platform in ('all','instagram','tiktok','youtube','facebook','x','snapchat','linkedin')
      )
      and exists (
        select 1 from public.campaign_formats cf
        where cf.campaign_id = c.id
          and cf.status = 'ready'
          and cf.format in ('social_post','social_story','social_reel','social_video')
      )
      and (
        not exists (
          select 1 from public.campaign_tests t
          where t.campaign_id = c.id and t.required = true
        )
        or exists (
          select 1
          from public.campaign_tests t
          join public.creator_campaign_tests ct on ct.campaign_test_id = t.id
          where t.campaign_id = c.id
            and t.required = true
            and ct.creator_id = (select auth.uid())
            and ct.completed = true
        )
      )
  )
);