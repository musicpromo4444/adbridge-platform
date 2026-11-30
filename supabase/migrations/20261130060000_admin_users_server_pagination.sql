-- Admin user directory: bounded pagination and server-side search.
-- SECURITY INVOKER preserves the caller's RLS context; only admins may execute.
create or replace function public.admin_list_profiles_page(
  p_role_filter text default 'all',
  p_search text default '',
  p_offset integer default 0
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_filter text := coalesce(p_role_filter, 'all');
  v_search text := lower(trim(coalesce(p_search, '')));
  v_offset integer := greatest(0, least(coalesce(p_offset, 0), 1000000));
  v_total integer;
  v_users jsonb;
  v_summary jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if v_filter not in ('all', 'creator', 'advertiser') then
    raise exception 'Invalid role filter' using errcode = '22023';
  end if;

  select count(*)::integer into v_total
  from public.profiles p
  where (v_filter = 'all' or
         (v_filter = 'creator' and p.role in ('creator','publisher')) or
         (v_filter = 'advertiser' and p.role = 'advertiser'))
    and (v_search = '' or
         lower(coalesce(p.display_name,'')) like '%' || v_search || '%' or
         lower(coalesce(p.email,'')) like '%' || v_search || '%' or
         lower(coalesce(p.platform,'')) like '%' || v_search || '%' or
         p.id::text like '%' || v_search || '%');

  select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc, q.id desc), '[]'::jsonb)
  into v_users
  from (
    select p.id, p.display_name, p.email, p.role, p.platform, p.verified, p.created_at
    from public.profiles p
    where (v_filter = 'all' or
           (v_filter = 'creator' and p.role in ('creator','publisher')) or
           (v_filter = 'advertiser' and p.role = 'advertiser'))
      and (v_search = '' or
           lower(coalesce(p.display_name,'')) like '%' || v_search || '%' or
           lower(coalesce(p.email,'')) like '%' || v_search || '%' or
           lower(coalesce(p.platform,'')) like '%' || v_search || '%' or
           p.id::text like '%' || v_search || '%')
    order by p.created_at desc, p.id desc
    offset v_offset limit 50
  ) q;

  select jsonb_build_object(
    'creators', count(*) filter (where p.role in ('creator','publisher')),
    'verified_creators', count(*) filter (where p.role in ('creator','publisher') and p.verified is true),
    'advertisers', count(*) filter (where p.role = 'advertiser'),
    'total', count(*)
  ) into v_summary
  from public.profiles p;

  return jsonb_build_object(
    'users', v_users, 'total_filtered', v_total,
    'offset', v_offset, 'page_size', 50, 'summary', v_summary
  );
end;
$$;

revoke all on function public.admin_list_profiles_page(text,text,integer) from public, anon;
grant execute on function public.admin_list_profiles_page(text,text,integer) to authenticated;
