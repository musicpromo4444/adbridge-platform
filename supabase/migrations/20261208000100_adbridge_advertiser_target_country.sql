-- Store the advertiser's intended audience country (where views should be delivered).
alter table public.campaigns
  add column if not exists target_country text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'campaigns_target_country_iso2_check'
      and conrelid = 'public.campaigns'::regclass
  ) then
    alter table public.campaigns
      add constraint campaigns_target_country_iso2_check
      check (target_country is null or target_country ~ '^[A-Z]{2}$');
  end if;
end $$;

create index if not exists campaigns_target_country_idx
  on public.campaigns(target_country)
  where target_country is not null;

-- Keep the existing 12-argument RPC available for already deployed clients.
-- New advertiser clients pass the required ISO-3166 alpha-2 target country.
create or replace function public.create_advertiser_campaign(
  p_name text,
  p_goal text,
  p_instructions text,
  p_platforms text[],
  p_formats text[],
  p_payment_method text,
  p_payment_rate numeric,
  p_max_budget numeric,
  p_desired_results integer,
  p_destination_url text,
  p_asset_types text[],
  p_asset_urls text[],
  p_target_country text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare
  v_country text := upper(trim(coalesce(p_target_country, '')));
  v_result jsonb;
  v_campaign_id uuid;
begin
  if not (v_country = any(array['AD', 'AE', 'AF', 'AG', 'AI', 'AL', 'AM', 'AO', 'AQ', 'AR', 'AS', 'AT', 'AU', 'AW', 'AX', 'AZ', 'BA', 'BB', 'BD', 'BE', 'BF', 'BG', 'BH', 'BI', 'BJ', 'BL', 'BM', 'BN', 'BO', 'BQ', 'BR', 'BS', 'BT', 'BV', 'BW', 'BY', 'BZ', 'CA', 'CC', 'CD', 'CF', 'CG', 'CH', 'CI', 'CK', 'CL', 'CM', 'CN', 'CO', 'CR', 'CU', 'CV', 'CW', 'CX', 'CY', 'CZ', 'DE', 'DJ', 'DK', 'DM', 'DO', 'DZ', 'EC', 'EE', 'EG', 'EH', 'ER', 'ES', 'ET', 'FI', 'FJ', 'FK', 'FM', 'FO', 'FR', 'GA', 'GD', 'GE', 'GF', 'GG', 'GH', 'GI', 'GL', 'GM', 'GN', 'GP', 'GQ', 'GR', 'GS', 'GT', 'GU', 'GW', 'GY', 'HK', 'HM', 'HN', 'HR', 'HT', 'HU', 'ID', 'IE', 'IL', 'IM', 'IN', 'IO', 'IQ', 'IR', 'IS', 'IT', 'JE', 'JM', 'JO', 'JP', 'KE', 'KG', 'KH', 'KI', 'KM', 'KN', 'KP', 'KR', 'KW', 'KY', 'KZ', 'LA', 'LB', 'LC', 'LI', 'LK', 'LR', 'LS', 'LT', 'LU', 'LV', 'LY', 'MA', 'MC', 'MD', 'ME', 'MF', 'MG', 'MH', 'MK', 'ML', 'MM', 'MN', 'MO', 'MP', 'MQ', 'MR', 'MS', 'MT', 'MU', 'MV', 'MW', 'MX', 'MY', 'MZ', 'NA', 'NC', 'NE', 'NF', 'NG', 'NI', 'NL', 'NO', 'NP', 'NR', 'NU', 'NZ', 'OM', 'PA', 'PE', 'PF', 'PG', 'PH', 'PK', 'PL', 'PM', 'PN', 'PR', 'PS', 'PT', 'PW', 'PY', 'QA', 'RE', 'RO', 'RS', 'RU', 'RW', 'SA', 'SB', 'SC', 'SD', 'SE', 'SG', 'SH', 'SI', 'SJ', 'SK', 'SL', 'SM', 'SN', 'SO', 'SR', 'SS', 'ST', 'SV', 'SX', 'SY', 'SZ', 'TC', 'TD', 'TF', 'TG', 'TH', 'TJ', 'TK', 'TL', 'TM', 'TN', 'TO', 'TR', 'TT', 'TV', 'TW', 'TZ', 'UA', 'UG', 'UM', 'US', 'UY', 'UZ', 'VA', 'VC', 'VE', 'VG', 'VI', 'VN', 'VU', 'WF', 'WS', 'YE', 'YT', 'ZA', 'ZM', 'ZW']::text[])) then
    raise exception 'Choose a valid target country' using errcode = '22023';
  end if;

  v_result := public.create_advertiser_campaign(
    p_name, p_goal, p_instructions, p_platforms, p_formats,
    p_payment_method, p_payment_rate, p_max_budget, p_desired_results,
    p_destination_url, p_asset_types, p_asset_urls
  );
  v_campaign_id := (v_result->>'campaign_id')::uuid;

  update public.campaigns
     set target_country = v_country, updated_at = now()
   where id = v_campaign_id
     and advertiser_id = auth.uid()
     and status = 'draft'
     and coalesce(funded_amount, 0) = 0;

  if not found then
    raise exception 'The campaign could not be assigned its target country' using errcode = '55000';
  end if;

  return v_result || jsonb_build_object('target_country', v_country);
end;
$function$;

revoke all on function public.create_advertiser_campaign(text,text,text,text[],text[],text,numeric,numeric,integer,text,text[],text[],text) from public, anon;
grant execute on function public.create_advertiser_campaign(text,text,text,text[],text[],text,numeric,numeric,integer,text,text[],text[],text) to authenticated;

create or replace function public.save_campaign_target_country(
  p_campaign_id uuid,
  p_target_country text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare
  v_country text := upper(trim(coalesce(p_target_country, '')));
  v_campaign public.campaigns%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if private.current_user_profile_role() <> 'advertiser' then
    raise exception 'Only advertisers can change campaign targeting' using errcode = '42501';
  end if;
  if not (v_country = any(array['AD', 'AE', 'AF', 'AG', 'AI', 'AL', 'AM', 'AO', 'AQ', 'AR', 'AS', 'AT', 'AU', 'AW', 'AX', 'AZ', 'BA', 'BB', 'BD', 'BE', 'BF', 'BG', 'BH', 'BI', 'BJ', 'BL', 'BM', 'BN', 'BO', 'BQ', 'BR', 'BS', 'BT', 'BV', 'BW', 'BY', 'BZ', 'CA', 'CC', 'CD', 'CF', 'CG', 'CH', 'CI', 'CK', 'CL', 'CM', 'CN', 'CO', 'CR', 'CU', 'CV', 'CW', 'CX', 'CY', 'CZ', 'DE', 'DJ', 'DK', 'DM', 'DO', 'DZ', 'EC', 'EE', 'EG', 'EH', 'ER', 'ES', 'ET', 'FI', 'FJ', 'FK', 'FM', 'FO', 'FR', 'GA', 'GD', 'GE', 'GF', 'GG', 'GH', 'GI', 'GL', 'GM', 'GN', 'GP', 'GQ', 'GR', 'GS', 'GT', 'GU', 'GW', 'GY', 'HK', 'HM', 'HN', 'HR', 'HT', 'HU', 'ID', 'IE', 'IL', 'IM', 'IN', 'IO', 'IQ', 'IR', 'IS', 'IT', 'JE', 'JM', 'JO', 'JP', 'KE', 'KG', 'KH', 'KI', 'KM', 'KN', 'KP', 'KR', 'KW', 'KY', 'KZ', 'LA', 'LB', 'LC', 'LI', 'LK', 'LR', 'LS', 'LT', 'LU', 'LV', 'LY', 'MA', 'MC', 'MD', 'ME', 'MF', 'MG', 'MH', 'MK', 'ML', 'MM', 'MN', 'MO', 'MP', 'MQ', 'MR', 'MS', 'MT', 'MU', 'MV', 'MW', 'MX', 'MY', 'MZ', 'NA', 'NC', 'NE', 'NF', 'NG', 'NI', 'NL', 'NO', 'NP', 'NR', 'NU', 'NZ', 'OM', 'PA', 'PE', 'PF', 'PG', 'PH', 'PK', 'PL', 'PM', 'PN', 'PR', 'PS', 'PT', 'PW', 'PY', 'QA', 'RE', 'RO', 'RS', 'RU', 'RW', 'SA', 'SB', 'SC', 'SD', 'SE', 'SG', 'SH', 'SI', 'SJ', 'SK', 'SL', 'SM', 'SN', 'SO', 'SR', 'SS', 'ST', 'SV', 'SX', 'SY', 'SZ', 'TC', 'TD', 'TF', 'TG', 'TH', 'TJ', 'TK', 'TL', 'TM', 'TN', 'TO', 'TR', 'TT', 'TV', 'TW', 'TZ', 'UA', 'UG', 'UM', 'US', 'UY', 'UZ', 'VA', 'VC', 'VE', 'VG', 'VI', 'VN', 'VU', 'WF', 'WS', 'YE', 'YT', 'ZA', 'ZM', 'ZW']::text[])) then
    raise exception 'Choose a valid target country' using errcode = '22023';
  end if;

  select * into v_campaign
    from public.campaigns
   where id = p_campaign_id
     and advertiser_id = auth.uid()
   for update;

  if not found then
    raise exception 'Campaign not found or not owned by this advertiser' using errcode = '42501';
  end if;
  if v_campaign.status <> 'draft' or coalesce(v_campaign.funded_amount, 0) > 0 then
    raise exception 'Campaign targeting is locked after funding' using errcode = '55000';
  end if;

  update public.campaigns
     set target_country = v_country, updated_at = now()
   where id = p_campaign_id;

  return jsonb_build_object('ok', true, 'campaign_id', p_campaign_id, 'target_country', v_country);
end;
$function$;

revoke all on function public.save_campaign_target_country(uuid,text) from public, anon;
grant execute on function public.save_campaign_target_country(uuid,text) to authenticated;
