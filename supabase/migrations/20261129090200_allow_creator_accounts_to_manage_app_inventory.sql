drop policy if exists "publisher_properties owner insert" on public.publisher_properties;
create policy "publisher_properties owner insert"
on public.publisher_properties for insert to authenticated
with check (
 publisher_id=(select auth.uid())
 and private.current_user_profile_role() in ('creator','publisher')
 and coalesce(verified,false)=false
);

drop policy if exists "publisher_campaigns_insert_own" on public.publisher_campaigns;
create policy "publisher_campaigns_insert_own"
on public.publisher_campaigns for insert to authenticated
with check (
 publisher_id=(select auth.uid())
 and private.current_user_profile_role() in ('creator','publisher')
 and exists(select 1 from public.campaigns c where c.id=publisher_campaigns.campaign_id and c.status in ('funded','active'))
 and exists(select 1 from public.campaign_platforms cp where cp.campaign_id=publisher_campaigns.campaign_id and (cp.platform=publisher_campaigns.selected_platform or cp.platform='all') and cp.enabled=true)
 and exists(select 1 from public.campaign_formats cf where cf.campaign_id=publisher_campaigns.campaign_id and cf.format=publisher_campaigns.selected_format and cf.status='ready')
 and selected_property_id is not null
 and exists(select 1 from public.publisher_properties pp where pp.id=publisher_campaigns.selected_property_id and pp.publisher_id=publisher_campaigns.publisher_id and pp.verified=true and pp.platforms @> array[publisher_campaigns.selected_platform] and pp.ad_formats @> array[publisher_campaigns.selected_format])
);