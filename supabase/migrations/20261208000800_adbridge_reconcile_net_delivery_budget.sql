-- Budget exhaustion must compare creator commitments against the net
-- delivery budget after the platform commission, not the gross advertiser spend.
do $migration$
declare
  v_definition text := pg_get_functiondef('private.reconcile_campaign_budget_completion(uuid)'::regprocedure);
  v_old text := $old$
  v_budget := least(
    greatest(coalesce(v_campaign.max_budget, 0), 0),
    greatest(coalesce(v_campaign.funded_amount, 0), 0)
  );
$old$;
  v_new text := $new$
  v_budget := greatest(coalesce(v_campaign.net_delivery_budget, 0), 0);
$new$;
begin
  if position(v_old in v_definition)=0 then
    raise exception 'Could not locate gross budget calculation in campaign completion reconciler';
  end if;
  execute replace(v_definition,v_old,v_new);
end;
$migration$;
