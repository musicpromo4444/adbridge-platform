alter policy "publisher_properties owner update"
on public.publisher_properties
using (
  publisher_id = (select auth.uid())
  and private.current_user_profile_role() = 'creator'::text
)
with check (
  publisher_id = (select auth.uid())
  and private.current_user_profile_role() = 'creator'::text
  and ((property_type <> all (array['android_app'::text, 'ios_app'::text])) or app_identifier is not null)
);

alter policy "publisher_properties_select_admin_or_own"
on public.publisher_properties
using (
  private.current_user_profile_role() = 'admin'::text
  or (publisher_id = (select auth.uid()) and private.current_user_profile_role() = 'creator'::text)
);

alter policy "publisher_campaigns_select"
on public.publisher_campaigns
using (
  (publisher_id = (select auth.uid()) and private.current_user_profile_role() = 'creator'::text)
  or exists (
    select 1 from public.campaigns c
    where c.id = publisher_campaigns.campaign_id and c.advertiser_id = (select auth.uid())
  )
  or private.current_user_profile_role() = 'admin'::text
);
