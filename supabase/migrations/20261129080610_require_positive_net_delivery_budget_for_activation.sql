-- Prevent campaigns with no net delivery budget from being activated.
DO $$
DECLARE v_definition text; v_old text; v_new text;
BEGIN
 v_definition:=pg_get_functiondef('public.set_campaign_status(uuid,text)'::regprocedure);
 v_old:=$old$
    or coalesce(v_campaign.funded_amount,0) < coalesce(v_campaign.max_budget,0)
  ) then
$old$;
 v_new:=$new$
    or coalesce(v_campaign.funded_amount,0) < coalesce(v_campaign.max_budget,0)
    or coalesce(v_campaign.net_delivery_budget,0) <= 0
  ) then
$new$;
 if position(v_old in v_definition)=0 then raise exception 'Activation budget marker not found'; end if;
 v_definition:=replace(v_definition,v_old,v_new);
 v_old:='raise exception ''campaign requires confirmed full funding before activation'' using errcode=''55000'';';
 v_new:='raise exception ''campaign requires confirmed full funding and a positive net delivery budget before activation'' using errcode=''55000'';';
 if position(v_old in v_definition)=0 then raise exception 'Activation message marker not found'; end if;
 v_definition:=replace(v_definition,v_old,v_new);
 execute v_definition;
END $$;
