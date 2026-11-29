create index if not exists creator_promo_materials_created_by_idx on public.creator_promo_materials(created_by);

revoke all on function public.get_adbridge_global_rankings() from public,anon,authenticated;

do $$
declare
 v_definition text;
 v_old text:='jsonb_build_object(''key'',''rankings'',''label'',''Global rankings function exists'',''ok'',to_regprocedure(''public.get_adbridge_global_rankings()'') is not null,''detail'',''Worldwide top 20 creator/publisher and advertiser ranking'')';
 v_new text:='jsonb_build_object(''key'',''rankings'',''label'',''Rankings are disabled for launch'',''ok'',not has_function_privilege(''anon'',''public.get_adbridge_global_rankings()''::regprocedure,''EXECUTE'') and not has_function_privilege(''authenticated'',''public.get_adbridge_global_rankings()''::regprocedure,''EXECUTE''),''detail'',''Ranking endpoint is disabled; this feature is deferred'')';
begin
 v_definition:=pg_get_functiondef('public.admin_launch_readiness()'::regprocedure);
 if position(v_old in v_definition)=0 then raise exception 'Ranking readiness check marker not found';end if;
 v_definition:=replace(v_definition,v_old,v_new);
 v_definition:=replace(v_definition,'Publisher inventory and event tables exist','Creator website/app inventory and event tables exist');
 v_definition:=replace(v_definition,'Publisher properties, applications and event records','Creator-owned website/app properties, placements and event records');
 v_definition:=replace(v_definition,'Publisher ad placement pipeline exists','Creator website/app ad placement pipeline exists');
 v_definition:=replace(v_definition,'Ad inventory, campaign delivery options and property signing keys','Ad inventory, campaign delivery options and Creator property signing keys');
 v_definition:=replace(v_definition,'Approved publisher applications create placements','Approved Creator applications create placements');
 v_definition:=replace(v_definition,'Verified publisher event payouts are ledger-settled','Verified Creator event payouts are ledger-settled');
 v_definition:=replace(v_definition,'Publisher earnings and withdrawal RPCs exist','Creator earnings and withdrawal RPCs exist');
 v_definition:=replace(v_definition,'Shared creator and publisher earnings balance and withdrawal requests','Shared Creator earnings balance and withdrawal requests');
 execute v_definition;
end $$;