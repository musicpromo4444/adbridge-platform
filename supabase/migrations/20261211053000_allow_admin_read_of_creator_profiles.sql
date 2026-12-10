drop policy if exists "profiles public creator read" on public.profiles;

create policy "profiles public creator read"
on public.profiles
for select
to anon, authenticated
using (
  role = 'creator'
  or id = (select auth.uid())
  or private.current_user_profile_role() = 'admin'
);