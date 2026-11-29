do $$
declare
 v_definition text;
 v_old text:='jsonb_build_object(''key'',''payout_gates'',''label'',''Verified payout gates exist'',''ok'',to_regprocedure(''public.record_tracking_click(text,text,text,text,text)'') is not null and to_regprocedure(''public.release_cpm_submission_payment(uuid)'') is not null and to_regprocedure(''public.record_cpa_conversion(uuid,text,text,text,numeric)'') is not null,''detail'',''CPC, CPM and CPA/CPI payout routines''),';
 v_new text:=v_old||E'\n jsonb_build_object(''key'',''paystack_creator_payout'',''label'',''Paystack Creator bank payout workflow exists'',''ok'',to_regprocedure(''public.admin_prepare_creator_paystack_transfer(uuid)'') is not null and to_regprocedure(''public.admin_list_creator_withdrawals(text,integer)'') is not null and exists(select 1 from information_schema.columns where table_schema=''public'' and table_name=''creator_withdrawals'' and column_name=''paystack_transfer_reference''),''detail'',''Admin-only, idempotent Paystack transfer preparation and webhook reconciliation''),';
begin
 v_definition:=pg_get_functiondef('public.admin_launch_readiness()'::regprocedure);
 if position(v_old in v_definition)=0 then raise exception 'Payout readiness insertion marker not found';end if;
 execute replace(v_definition,v_old,v_new);
end $$;