-- Do not accept performance-based country targeting on social networks
-- whose public metrics cannot verify the viewer's country. Fixed-fee creator
-- work remains available for social platforms.
do $migration$
declare
  v_create text := pg_get_functiondef(
    'public.create_advertiser_campaign(text,text,text,text[],text[],text,numeric,numeric,integer,text,text[],text[],text)'::regprocedure
  );
  v_save text := pg_get_functiondef('public.save_campaign_target_country(uuid,text)'::regprocedure);
  v_old text;
  v_new text;
begin
  v_old := '  v_result := public.create_advertiser_campaign(';
  v_new := $block$
  if lower(coalesce(p_payment_method,'')) in ('cpm','views','cpc','link_traffic','cpi','cpa','actions')
     and exists (
       select 1
       from unnest(coalesce(p_platforms,array[]::text[])) as selected(platform)
       where selected.platform not in ('website','web_app','android_app','ios_app')
     ) then
    raise exception 'Country-targeted performance campaigns require website/app placements because social platform metrics do not verify viewer country'
      using errcode='22023';
  end if;

  v_result := public.create_advertiser_campaign(
$block$;
  if position(v_old in v_create)=0 then
    raise exception 'Could not locate campaign creation wrapper call';
  end if;
  v_create := replace(v_create,v_old,v_new);

  v_old := $old$
  if v_campaign.status <> 'draft' or coalesce(v_campaign.funded_amount, 0) > 0 then
    raise exception 'Campaign targeting is locked after funding' using errcode = '55000';
  end if;
$old$;
  v_new := $new$
  if v_campaign.status <> 'draft' or coalesce(v_campaign.funded_amount, 0) > 0 then
    raise exception 'Campaign targeting is locked after funding' using errcode = '55000';
  end if;

  if lower(coalesce(v_campaign.payment_method,'')) in ('cpm','views','cpc','link_traffic','cpi','cpa','actions')
     and (
       exists (
         select 1 from public.campaign_platforms cp
         where cp.campaign_id=p_campaign_id and cp.enabled
           and cp.platform not in ('website','web_app','android_app','ios_app')
       )
       or (
         not exists (
           select 1 from public.campaign_platforms cp
           where cp.campaign_id=p_campaign_id and cp.enabled
         )
         and lower(coalesce(v_campaign.platform,'')) not in ('website','web_app','android_app','ios_app')
       )
     ) then
    raise exception 'Country-targeted performance campaigns require website/app placements because social platform metrics do not verify viewer country'
      using errcode='22023';
  end if;
$new$;
  if position(v_old in v_save)=0 then
    raise exception 'Could not locate campaign draft lock in target-country update RPC';
  end if;
  v_save := replace(v_save,v_old,v_new);

  execute v_create;
  execute v_save;
end;
$migration$;
