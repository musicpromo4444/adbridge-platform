drop policy if exists "publisher_properties owner insert" on public.publisher_properties;
create policy "publisher_properties owner insert" on public.publisher_properties for insert to authenticated
with check (
 publisher_id=(select auth.uid())
 and private.current_user_profile_role() in ('creator','publisher')
 and coalesce(verified,false)=false
 and (property_type not in ('android_app','ios_app') or app_identifier is not null)
);
drop policy if exists "publisher_properties owner update" on public.publisher_properties;
create policy "publisher_properties owner update" on public.publisher_properties for update to authenticated
using(publisher_id=(select auth.uid()))
with check(
 publisher_id=(select auth.uid())
 and (property_type not in ('android_app','ios_app') or app_identifier is not null)
);