-- Pending refund requests reserve campaign funds immediately; do not present
-- those amounts as still available in the advertiser budget dashboard.
do $migration$
declare
  v_definition text := pg_get_functiondef('public.get_my_campaign_budget_summary()'::regprocedure);
  v_old text := 'coalesce(sum(p.amount) filter (where p.type=''refund'' and p.status in (''held'',''released'')),0) as refunds';
  v_new text := 'coalesce(sum(p.amount) filter (where p.type=''refund'' and p.status in (''pending'',''held'',''released'',''refunded'')),0) as refunds';
begin
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate refund calculation in get_my_campaign_budget_summary';
  end if;
  execute replace(v_definition,v_old,v_new);
end;
$migration$;
