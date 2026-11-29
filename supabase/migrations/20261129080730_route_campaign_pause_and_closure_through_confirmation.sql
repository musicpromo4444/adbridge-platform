-- Direct status RPC calls must not bypass the financial pause/closure quote.
DO $$
DECLARE v_definition text; v_old text; v_new text;
BEGIN
 v_definition:=pg_get_functiondef('public.set_campaign_status(uuid,text)'::regprocedure);
 v_old:='if p_status not in (''active'',''paused'',''closed'',''cancelled'',''completed'') then';
 v_new:='if p_status not in (''active'',''completed'') then';
 if position(v_old in v_definition)=0 then raise exception 'Status allow-list marker not found'; end if;
 v_definition:=replace(v_definition,v_old,v_new);
 v_old:='''invalid campaign status'' using errcode=''22023'';';
 v_new:='''invalid campaign status; use confirm_campaign_stop for pause or closure'' using errcode=''22023'';';
 if position(v_old in v_definition)=0 then raise exception 'Status message marker not found'; end if;
 v_definition:=replace(v_definition,v_old,v_new);
 v_old:='if v_role <> ''admin'' and p_status not in (''active'',''paused'',''closed'') then';
 v_new:='if v_role <> ''admin'' and p_status <> ''active'' then';
 if position(v_old in v_definition)=0 then raise exception 'Advertiser status restriction marker not found'; end if;
 v_definition:=replace(v_definition,v_old,v_new);
 v_old:='''advertisers may only activate, pause or close their campaigns'' using errcode=''42501'';';
 v_new:='''advertisers may only activate campaigns directly; pause and close through the campaign stop confirmation'' using errcode=''42501'';';
 if position(v_old in v_definition)=0 then raise exception 'Advertiser restriction message marker not found'; end if;
 v_definition:=replace(v_definition,v_old,v_new);
 execute v_definition;
END $$;
