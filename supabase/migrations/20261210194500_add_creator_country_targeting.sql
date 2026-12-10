alter table public.profiles
  add column if not exists country_code text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_country_code_iso2_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_country_code_iso2_check
      check (country_code is null or country_code ~ '^[A-Z]{2}$');
  end if;
end $$;

create index if not exists campaigns_target_country_status_idx
  on public.campaigns (target_country, status);
