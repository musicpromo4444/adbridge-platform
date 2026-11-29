-- Return the newly-created refund payment id so admin and advertiser workflows
-- can immediately hand the exact refund request to the processor.
DO $$
DECLARE v_definition text; v_old text; v_new text;
BEGIN
 v_definition:=pg_get_functiondef('public.confirm_campaign_stop(uuid,text)'::regprocedure);
 v_old:='  fee_amount numeric;';
 v_new:='  fee_amount numeric;
  v_refund_payment_id uuid;';
 if position(v_old in v_definition)=0 then raise exception 'Stop quote declaration marker not found'; end if;
 v_definition:=replace(v_definition,v_old,v_new);
 v_old:=$old$
      insert into public.campaign_payments(campaign_id,amount,type,status,provider)
      values(p_campaign_id,refund_amount,'refund','pending','AdBridge refund request');
$old$;
 v_new:=$new$
      insert into public.campaign_payments(campaign_id,amount,type,status,provider)
      values(p_campaign_id,refund_amount,'refund','pending','AdBridge refund request')
      returning id into v_refund_payment_id;
$new$;
 if position(v_old in v_definition)=0 then raise exception 'Refund insert marker not found'; end if;
 v_definition:=replace(v_definition,v_old,v_new);
 v_old:='''refund_amount'',refund_amount,''refund_status'',case when refund_amount>0 then ''pending'' else ''not_applicable'' end,';
 v_new:='''refund_amount'',refund_amount,''refund_payment_id'',v_refund_payment_id,''refund_status'',case when refund_amount>0 then ''pending'' else ''not_applicable'' end,';
 if position(v_old in v_definition)=0 then raise exception 'Refund response marker not found'; end if;
 v_definition:=replace(v_definition,v_old,v_new);
 execute v_definition;
END $$;
