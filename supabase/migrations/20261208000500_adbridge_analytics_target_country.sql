-- Include target audience country in the advertiser-only measurement summary
-- so the analytics client does not need a second direct campaign-table query.
do $migration$
declare
  v_definition text := pg_get_functiondef('public.get_campaign_measurement_summary(uuid)'::regprocedure);
  v_old text := '''payment_rate'',c.payment_rate,';
  v_new text := '''payment_rate'',c.payment_rate,''target_country'',c.target_country,';
begin
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate campaign measurement summary payment rate field';
  end if;
  execute replace(v_definition,v_old,v_new);
end;
$migration$;
