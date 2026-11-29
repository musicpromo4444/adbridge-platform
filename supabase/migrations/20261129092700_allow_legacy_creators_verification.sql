do $$
declare v_definition text;v_old text:='where id=v_submission.creator_id and role=''creator''';v_new text:='where id=v_submission.creator_id and role in (''creator'',''publisher'')';
begin
 v_definition:=pg_get_functiondef('public.admin_review_creator_verification(uuid,text,text)'::regprocedure);
 if position(v_old in v_definition)=0 then raise exception 'Expected Creator role check not found in verification review function';end if;
 execute replace(v_definition,v_old,v_new);
end $$;