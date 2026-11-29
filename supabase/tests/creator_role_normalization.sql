-- Read-only post-migration assertion for the two customer account model.
-- Website and app inventory remains attached to Creator profiles.
do $$
begin
  if exists (
    select 1
    from public.profiles
    where role = 'publisher'
  ) then
    raise exception 'Legacy publisher profiles remain after Creator normalization';
  end if;
end;
$$;
