do $$
declare v_definition text;v_old text:='if v_role<>''creator'' then raise exception ''Creator account required'' using errcode=''42501''; end if;';v_new text:='if v_role not in (''creator'',''publisher'') then raise exception ''Creator account required'' using errcode=''42501''; end if;';
begin
 v_definition:=pg_get_functiondef('public.submit_creator_verification(text,text,text,text)'::regprocedure);
 if position(v_old in v_definition)=0 then raise exception 'Expected Creator role check not found in submit verification function';end if;
 execute replace(v_definition,v_old,v_new);
end $$;