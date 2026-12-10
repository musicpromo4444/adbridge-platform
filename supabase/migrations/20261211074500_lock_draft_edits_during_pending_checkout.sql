CREATE OR REPLACE FUNCTION public.save_campaign_destination(p_campaign_id uuid, p_target_url text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_campaign public.campaigns%rowtype;
  v_role text := private.current_user_profile_role();
  v_url text := nullif(trim(p_target_url), '');
begin
  if auth.uid() is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  select * into v_campaign
  from public.campaigns
  where id = p_campaign_id
  for update;

  if not found then
    raise exception 'campaign not found' using errcode = 'P0002';
  end if;

  if v_role <> 'admin' and not (v_role = 'advertiser' and v_campaign.advertiser_id = auth.uid()) then
    raise exception 'not authorized to edit this campaign' using errcode = '42501';
  end if;

  if v_campaign.status <> 'draft' or coalesce(v_campaign.funded_amount, 0) > 0 then
    raise exception 'destination URL is locked after funding' using errcode = '55000';
  end if;
  if exists (
    select 1 from public.campaign_payments
    where campaign_id = p_campaign_id and type = 'funding' and status = 'pending'
  ) then
    raise exception 'A funding checkout is pending. Complete or reconcile it before editing this draft.'
      using errcode = '55000';
  end if;

  if v_url is null then
    delete from public.campaign_destination_urls
    where campaign_id = p_campaign_id;
  else
    if length(v_url) > 2048 or v_url !~* '^https?://[^[:space:]]+$' then
      raise exception 'enter a valid http or https destination URL' using errcode = '22023';
    end if;

    insert into public.campaign_destination_urls(campaign_id, target_url)
    values (p_campaign_id, v_url)
    on conflict (campaign_id) do update set target_url = excluded.target_url;
  end if;

  return jsonb_build_object('ok', true, 'campaign_id', p_campaign_id, 'destination_saved', v_url is not null);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.save_campaign_target_country(p_campaign_id uuid, p_target_country text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_country text := upper(trim(coalesce(p_target_country, '')));
  v_campaign public.campaigns%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if private.current_user_profile_role() <> 'advertiser' then
    raise exception 'Only advertisers can change campaign targeting' using errcode = '42501';
  end if;
  if not (v_country = any(array['AD', 'AE', 'AF', 'AG', 'AI', 'AL', 'AM', 'AO', 'AQ', 'AR', 'AS', 'AT', 'AU', 'AW', 'AX', 'AZ', 'BA', 'BB', 'BD', 'BE', 'BF', 'BG', 'BH', 'BI', 'BJ', 'BL', 'BM', 'BN', 'BO', 'BQ', 'BR', 'BS', 'BT', 'BV', 'BW', 'BY', 'BZ', 'CA', 'CC', 'CD', 'CF', 'CG', 'CH', 'CI', 'CK', 'CL', 'CM', 'CN', 'CO', 'CR', 'CU', 'CV', 'CW', 'CX', 'CY', 'CZ', 'DE', 'DJ', 'DK', 'DM', 'DO', 'DZ', 'EC', 'EE', 'EG', 'EH', 'ER', 'ES', 'ET', 'FI', 'FJ', 'FK', 'FM', 'FO', 'FR', 'GA', 'GD', 'GE', 'GF', 'GG', 'GH', 'GI', 'GL', 'GM', 'GN', 'GP', 'GQ', 'GR', 'GS', 'GT', 'GU', 'GW', 'GY', 'HK', 'HM', 'HN', 'HR', 'HT', 'HU', 'ID', 'IE', 'IL', 'IM', 'IN', 'IO', 'IQ', 'IR', 'IS', 'IT', 'JE', 'JM', 'JO', 'JP', 'KE', 'KG', 'KH', 'KI', 'KM', 'KN', 'KP', 'KR', 'KW', 'KY', 'KZ', 'LA', 'LB', 'LC', 'LI', 'LK', 'LR', 'LS', 'LT', 'LU', 'LV', 'LY', 'MA', 'MC', 'MD', 'ME', 'MF', 'MG', 'MH', 'MK', 'ML', 'MM', 'MN', 'MO', 'MP', 'MQ', 'MR', 'MS', 'MT', 'MU', 'MV', 'MW', 'MX', 'MY', 'MZ', 'NA', 'NC', 'NE', 'NF', 'NG', 'NI', 'NL', 'NO', 'NP', 'NR', 'NU', 'NZ', 'OM', 'PA', 'PE', 'PF', 'PG', 'PH', 'PK', 'PL', 'PM', 'PN', 'PR', 'PS', 'PT', 'PW', 'PY', 'QA', 'RE', 'RO', 'RS', 'RU', 'RW', 'SA', 'SB', 'SC', 'SD', 'SE', 'SG', 'SH', 'SI', 'SJ', 'SK', 'SL', 'SM', 'SN', 'SO', 'SR', 'SS', 'ST', 'SV', 'SX', 'SY', 'SZ', 'TC', 'TD', 'TF', 'TG', 'TH', 'TJ', 'TK', 'TL', 'TM', 'TN', 'TO', 'TR', 'TT', 'TV', 'TW', 'TZ', 'UA', 'UG', 'UM', 'US', 'UY', 'UZ', 'VA', 'VC', 'VE', 'VG', 'VI', 'VN', 'VU', 'WF', 'WS', 'YE', 'YT', 'ZA', 'ZM', 'ZW']::text[])) then
    raise exception 'Choose a valid target country' using errcode = '22023';
  end if;

  select * into v_campaign
    from public.campaigns
   where id = p_campaign_id
     and advertiser_id = auth.uid()
   for update;

  if not found then
    raise exception 'Campaign not found or not owned by this advertiser' using errcode = '42501';
  end if;
  if v_campaign.status <> 'draft' or coalesce(v_campaign.funded_amount, 0) > 0 then
    raise exception 'Campaign targeting is locked after funding' using errcode = '55000';
  end if;
  if exists (
    select 1 from public.campaign_payments
    where campaign_id = p_campaign_id and type = 'funding' and status = 'pending'
  ) then
    raise exception 'A funding checkout is pending. Complete or reconcile it before editing this draft.'
      using errcode = '55000';
  end if;

  if lower(coalesce(v_campaign.payment_method,'')) in ('cpm','views','cpc','link_traffic','cpi','cpa','actions')
     and exists (
       select 1 from public.campaign_platforms cp
       where cp.campaign_id = p_campaign_id
         and cp.enabled = true
         and cp.platform not in ('website','web_app','android_app','ios_app')
     ) then
    raise exception 'Country-targeted performance campaigns require website or app placements because social platform metrics cannot verify viewer country'
      using errcode='22023';
  end if;


  update public.campaigns
     set target_country = v_country, updated_at = now()
   where id = p_campaign_id;

  return jsonb_build_object('ok', true, 'campaign_id', p_campaign_id, 'target_country', v_country);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.replace_campaign_delivery_options(p_campaign_id uuid, p_platforms text[], p_formats text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_user uuid:=auth.uid();
 v_role text;
 v_campaign public.campaigns%rowtype;
 v_platform_count integer;
 v_format_count integer;
begin
 if v_user is null then raise exception 'Authentication required' using errcode='42501'; end if;
 v_role:=private.current_user_profile_role();
 select * into v_campaign from public.campaigns where id=p_campaign_id for update;
 if not found then raise exception 'Campaign not found' using errcode='P0002'; end if;
 if v_role<>'admin' and not(v_role='advertiser' and v_campaign.advertiser_id=v_user) then raise exception 'Not authorized to edit this campaign' using errcode='42501'; end if;
 if v_campaign.status<>'draft' or coalesce(v_campaign.funded_amount,0)>0 then raise exception 'Only unfunded draft campaigns can change delivery options' using errcode='55000'; end if;
  if exists (
    select 1 from public.campaign_payments
    where campaign_id = p_campaign_id and type = 'funding' and status = 'pending'
  ) then
    raise exception 'A funding checkout is pending. Complete or reconcile it before editing this draft.'
      using errcode = '55000';
  end if;
 if p_platforms is null or cardinality(p_platforms)=0 or p_formats is null or cardinality(p_formats)=0 then raise exception 'Choose at least one platform and one delivery format' using errcode='22023'; end if;
 if exists(select 1 from unnest(p_platforms) x where x not in ('instagram','tiktok','youtube','facebook','x','snapchat','linkedin','website','web_app','android_app','ios_app','all')) then raise exception 'Unsupported campaign platform' using errcode='22023'; end if;
 if exists(select 1 from unnest(p_formats) x where x not in ('web','web_app','android_app','ios_app','social_post','social_story','social_reel','social_video','web_banner','web_native','web_interstitial','web_video','app_banner','app_native','app_interstitial','app_video','app_rewarded_video')) then raise exception 'Unsupported campaign delivery format' using errcode='22023'; end if;
 select count(distinct x) into v_platform_count from unnest(p_platforms) x;
 select count(distinct x) into v_format_count from unnest(p_formats) x;
 if v_platform_count<>cardinality(p_platforms) or v_format_count<>cardinality(p_formats) then raise exception 'Duplicate platform or format selections are not allowed' using errcode='22023'; end if;
 -- Reject combinations that cannot be delivered by the selected inventory type.
 if lower(coalesce(v_campaign.payment_method,'')) in ('cpm','views','cpc','link_traffic','cpi','cpa','actions')
    and exists (
      select 1 from unnest(p_platforms) selected(platform)
      where selected.platform not in ('website','web_app','android_app','ios_app')
    ) then
   raise exception 'Country-targeted performance campaigns require website or app placements because social platform metrics cannot verify viewer country'
     using errcode='22023';
 end if;
 if exists(select 1 from unnest(p_formats) f where f like 'social_%')
    and not exists(select 1 from unnest(p_platforms) p where p in ('all','instagram','tiktok','youtube','facebook','x','snapchat','linkedin')) then
   raise exception 'Social delivery formats require at least one social platform' using errcode='22023';
 end if;
 if exists(select 1 from unnest(p_formats) f where f in ('web_banner','web_native','web_interstitial','web_video'))
    and not exists(select 1 from unnest(p_platforms) p where p in ('all','website','web_app')) then
   raise exception 'Website delivery formats require a website or web app platform' using errcode='22023';
 end if;
 if 'web'=any(p_formats) and not ('all'=any(p_platforms) or 'website'=any(p_platforms)) then
   raise exception 'Web format requires the Website platform' using errcode='22023';
 end if;
 if 'web_app'=any(p_formats) and not ('all'=any(p_platforms) or 'web_app'=any(p_platforms)) then
   raise exception 'Web App format requires the Web App platform' using errcode='22023';
 end if;
 if 'android_app'=any(p_formats) and not ('all'=any(p_platforms) or 'android_app'=any(p_platforms)) then
   raise exception 'Android App format requires the Android App platform' using errcode='22023';
 end if;
 if 'ios_app'=any(p_formats) and not ('all'=any(p_platforms) or 'ios_app'=any(p_platforms)) then
   raise exception 'iOS App format requires the iOS App platform' using errcode='22023';
 end if;
 if exists(select 1 from unnest(p_formats) f where f like 'app_%')
    and not exists(select 1 from unnest(p_platforms) p where p in ('all','android_app','ios_app')) then
   raise exception 'In-app formats require an Android App or iOS App platform' using errcode='22023';
 end if;
 delete from public.campaign_platforms where campaign_id=p_campaign_id;
 insert into public.campaign_platforms(campaign_id,platform,enabled)
 select p_campaign_id,x,true from unnest(p_platforms) x;
 delete from public.campaign_formats where campaign_id=p_campaign_id;
 insert into public.campaign_formats(campaign_id,format,status)
 select p_campaign_id,x,'ready' from unnest(p_formats) x;
 return jsonb_build_object('success',true,'platform_count',v_platform_count,'format_count',v_format_count);
end; $function$
;