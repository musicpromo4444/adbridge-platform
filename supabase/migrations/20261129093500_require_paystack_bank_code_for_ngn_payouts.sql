do $$
declare v_definition text;v_old text:='if p_payout_method=''bank_transfer'' and (nullif(trim(p_account_holder),'''') is null or nullif(trim(p_bank_name),'''') is null or nullif(trim(p_account_number),'''') is null) then';v_new text:='if p_payout_method=''bank_transfer'' and (nullif(trim(p_account_holder),'''') is null or nullif(trim(p_bank_name),'''') is null or nullif(trim(p_account_number),'''') is null or (upper(p_country_code)=''NG'' and upper(p_currency_code)=''NGN'' and nullif(trim(p_routing_code),'''') is null)) then';
begin
 v_definition:=pg_get_functiondef('public.save_creator_payout_method(text,text,text,text,text,text,text,text,text,text,text,text,text)'::regprocedure);
 if position(v_old in v_definition)=0 then raise exception 'Payout bank details validation marker not found';end if;
 execute replace(v_definition,v_old,v_new);
end $$;