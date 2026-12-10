create or replace function public.admin_list_users()
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $function$
declare
  v_users jsonb;
begin
  if private.current_user_profile_role() <> 'admin' then
    raise exception 'administrator access required' using errcode = '42501';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'display_name', p.display_name,
        'email', u.email,
        'role', p.role,
        'platform', p.platform,
        'verified', p.verified,
        'created_at', p.created_at
      ) order by p.created_at desc
    ),
    '[]'::jsonb
  )
  into v_users
  from public.profiles p
  left join auth.users u on u.id = p.id;

  return v_users;
end;
$function$;

revoke all on function public.admin_list_users() from public;
grant execute on function public.admin_list_users() to authenticated;

revoke select on table public.profiles from authenticated;
revoke select (email) on table public.profiles from authenticated;
grant select (id, role, display_name, platform, bio, created_at, verified, country_code)
on table public.profiles to authenticated;