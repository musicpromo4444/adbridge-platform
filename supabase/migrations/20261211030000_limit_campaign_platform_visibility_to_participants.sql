drop policy if exists "campaign_platforms_select_authenticated" on public.campaign_platforms;

create policy "campaign_platforms_select_authenticated"
on public.campaign_platforms
for select
to authenticated
using (
  exists (
    select 1
    from public.campaigns c
    where c.id = campaign_platforms.campaign_id
      and (
        c.status = 'active'
        or c.advertiser_id = (select auth.uid())
        or private.current_user_profile_role() = 'admin'
      )
  )
);