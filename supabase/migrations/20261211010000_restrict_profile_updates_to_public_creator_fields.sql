revoke update on table public.profiles from authenticated;
grant update (display_name, platform, bio, country_code)
on table public.profiles to authenticated;