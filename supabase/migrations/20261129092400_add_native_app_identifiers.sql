alter table public.publisher_properties add column if not exists app_identifier text;
do $$
begin
 if not exists(select 1 from pg_constraint where conname='publisher_properties_app_identifier_format' and conrelid='public.publisher_properties'::regclass) then
  alter table public.publisher_properties add constraint publisher_properties_app_identifier_format
   check(app_identifier is null or app_identifier ~ '^[A-Za-z0-9][A-Za-z0-9._-]{1,254}$');
 end if;
end $$;
comment on column public.publisher_properties.app_identifier is 'Native Android package name or iOS bundle identifier used to authenticate server-signed app events. The URL field remains the public app-store listing.';