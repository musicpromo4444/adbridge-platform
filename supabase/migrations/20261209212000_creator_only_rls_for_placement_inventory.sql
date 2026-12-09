alter policy "creator_promo_materials_creator_read"
on public.creator_promo_materials
using (private.current_user_profile_role() = any (array['creator'::text, 'admin'::text]));

alter policy "profiles public creator read"
on public.profiles
using ((role = 'creator'::text) or (id = (select auth.uid())));

alter policy "publisher_campaigns_insert_own"
on public.publisher_campaigns
with check (
  publisher_id = (select auth.uid())
  and private.current_user_profile_role() = 'creator'::text
  and exists (
    select 1 from public.campaigns c
    where c.id = publisher_campaigns.campaign_id and c.status = 'active'
  )
  and exists (
    select 1 from public.campaign_platforms cp
    where cp.campaign_id = publisher_campaigns.campaign_id
      and (cp.platform = publisher_campaigns.selected_platform or cp.platform = 'all')
      and cp.enabled = true
  )
  and exists (
    select 1 from public.campaign_formats cf
    where cf.campaign_id = publisher_campaigns.campaign_id
      and cf.format = publisher_campaigns.selected_format
      and cf.status = 'ready'
  )
  and selected_property_id is not null
  and exists (
    select 1 from public.publisher_properties pp
    where pp.id = publisher_campaigns.selected_property_id
      and pp.publisher_id = publisher_campaigns.publisher_id
      and pp.verified = true
      and pp.platforms @> array[publisher_campaigns.selected_platform]
      and pp.ad_formats @> array[publisher_campaigns.selected_format]
  )
);

alter policy "publisher_properties owner insert"
on public.publisher_properties
with check (
  publisher_id = (select auth.uid())
  and private.current_user_profile_role() = 'creator'::text
  and coalesce(verified, false) = false
  and (
    property_type <> all (array['android_app'::text, 'ios_app'::text])
    or app_identifier is not null
  )
);
