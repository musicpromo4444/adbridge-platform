drop policy if exists "profiles self insert" on public.profiles;
create policy "profiles self insert" on public.profiles for insert to authenticated
with check(id=(select auth.uid()) and role in ('creator','advertiser'));
drop policy if exists "profiles public creator read" on public.profiles;
create policy "profiles public creator read" on public.profiles for select to anon,authenticated
using(role in ('creator','publisher') or id=(select auth.uid()));