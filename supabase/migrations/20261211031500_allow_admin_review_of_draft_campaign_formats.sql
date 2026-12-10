drop policy if exists "active campaign formats are visible" on public.campaign_formats;

create policy "active campaign formats are visible"
on public.campaign_formats
for select
to authenticated
using (
  exists (
    select 1
    from public.campaigns c
    where c.id = campaign_formats.campaign_id
      and (
        c.status = 'active'
        or c.advertiser_id = (select auth.uid())
        or private.current_user_profile_role() = 'admin'
      )
  )
);