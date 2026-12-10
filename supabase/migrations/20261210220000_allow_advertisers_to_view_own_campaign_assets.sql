drop policy if exists "advertisers view own campaign assets" on public.campaign_assets;

create policy "advertisers view own campaign assets"
on public.campaign_assets
for select
to authenticated
using (
  exists (
    select 1
    from public.campaigns c
    where c.id = campaign_assets.campaign_id
      and (
        c.advertiser_id = (select auth.uid())
        or private.current_user_profile_role() = 'admin'
      )
  )
);