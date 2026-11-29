-- Normalize the retired account type into the single Creator account.
-- Website and app inventory remains a Creator capability; its legacy table names are unchanged.
update public.profiles
set role = 'creator'
where role = 'publisher';

