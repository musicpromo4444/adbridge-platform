alter policy "publisher_channels_insert_own"
on public.publisher_channels
with check (
  publisher_id = (select auth.uid())
  and private.current_user_profile_role() = 'creator'::text
  and coalesce(verified, false) = false
);

alter policy "publisher_channels_select_admin_or_own"
on public.publisher_channels
using (
  private.current_user_profile_role() = 'admin'::text
  or (publisher_id = (select auth.uid()) and private.current_user_profile_role() = 'creator'::text)
);

alter policy "publisher_channels_update_own"
on public.publisher_channels
using (
  publisher_id = (select auth.uid()) and private.current_user_profile_role() = 'creator'::text
)
with check (
  publisher_id = (select auth.uid()) and private.current_user_profile_role() = 'creator'::text
);

alter policy "publisher_channels_delete_own"
on public.publisher_channels
using (
  publisher_id = (select auth.uid()) and private.current_user_profile_role() = 'creator'::text
);
