create or replace function public.create_my_profile(
  p_role text,
  p_display_name text,
  p_country_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, private, pg_temp
as $function$
declare
  v_user_id uuid := auth.uid();
  v_email text;
  v_existing_role text;
  v_country text := upper(trim(coalesce(p_country_code,'')));
begin
  if v_user_id is null then
    raise exception 'Sign in before creating your AdBridge profile' using errcode = '42501';
  end if;
  if p_role not in ('creator','advertiser') then
    raise exception 'Choose Creator or Advertiser as your account type' using errcode = '22023';
  end if;
  if nullif(trim(p_display_name),'') is null or char_length(trim(p_display_name)) > 100 then
    raise exception 'Enter a name between 1 and 100 characters' using errcode = '22023';
  end if;
  if p_role = 'creator' and v_country !~ '^[A-Z]{2}$' then
    raise exception 'Choose a valid country for your Creator account' using errcode = '22023';
  end if;

  select u.email into v_email
  from auth.users u
  where u.id = v_user_id;

  if v_email is null then
    raise exception 'Your authenticated email could not be found' using errcode = 'P0002';
  end if;

  select p.role into v_existing_role
  from public.profiles p
  where p.id = v_user_id;

  if found then
    if v_existing_role <> p_role then
      raise exception 'An AdBridge profile already exists for this account' using errcode = '23505';
    end if;
    return jsonb_build_object('ok',true,'user_id',v_user_id,'role',v_existing_role,'existing',true);
  end if;

  insert into public.profiles(id,role,display_name,email,verified,country_code)
  values(v_user_id,p_role,trim(p_display_name),v_email,false,case when p_role='creator' then v_country else null end);

  return jsonb_build_object('ok',true,'user_id',v_user_id,'role',p_role,'existing',false);
end;
$function$;

revoke all on function public.create_my_profile(text,text,text) from public;
grant execute on function public.create_my_profile(text,text,text) to authenticated;