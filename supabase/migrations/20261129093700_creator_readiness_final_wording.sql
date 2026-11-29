do $$
declare v_definition text;
begin
 v_definition:=pg_get_functiondef('public.admin_launch_readiness()'::regprocedure);
 v_definition:=replace(v_definition,'Click, publisher, platform metric and conversion sources','Click, Creator website/app, platform metric and conversion sources');
 execute v_definition;
end $$;