-- Include the platform commission in the cancellation-retention target and
-- refund it when the verified-delivery tier does not require retaining it.
DO $$
DECLARE
  v_definition text;
  v_decl_old text := '  target_retention numeric := 0;';
  v_decl_new text := $new$  target_retention numeric := 0;
  creator_spent numeric := 0;
  platform_fee_spent numeric := 0;
  commission_refund_amount numeric := 0;
  target_after_creator numeric := 0;$new$;
  v_balance_old text := '  available := greatest(0,funded-spent-already_refunded);';
  v_balance_new text := $new$
  select coalesce(sum(amount),0) into creator_spent
  from public.campaign_payments
  where campaign_id=p_campaign_id and type='creator_payment' and status in ('pending','held','released');
  select coalesce(sum(amount),0) into platform_fee_spent
  from public.campaign_payments
  where campaign_id=p_campaign_id and type='platform_fee' and status in ('pending','held','released');
  available := greatest(0,funded-spent-already_refunded);$new$;
  v_calc_old text := $old$
    fee_amount := least(available,greatest(0,target_retention-spent));
    refund_amount := greatest(0,available-fee_amount);
$old$;
  v_calc_new text := $new$
    target_after_creator := greatest(0,target_retention-creator_spent);
    commission_refund_amount := greatest(0,platform_fee_spent-target_after_creator);
    fee_amount := least(available,greatest(0,target_after_creator-platform_fee_spent));
    refund_amount := greatest(0,available-fee_amount+commission_refund_amount);
$new$;
  v_json_old text := $old$
    'retention_amount',target_retention,'fee_amount',fee_amount,'refund_amount',refund_amount,
$old$;
  v_json_new text := $new$
    'retention_amount',target_retention,'creator_payments_counted',creator_spent,
    'platform_fee_amount',platform_fee_spent,'commission_refund_amount',commission_refund_amount,
    'fee_amount',fee_amount,'refund_amount',refund_amount,
$new$;
  v_explain_old text := 'Amounts already paid to creators count toward the retention total; the remaining eligible balance becomes a refund request.';
  v_explain_new text := 'Creator payments and retained platform commission count toward the retention target. Excess commission is included in the refund; additional retention is applied only to reach the target.';
BEGIN
  v_definition := pg_get_functiondef('public.get_campaign_stop_quote(uuid,text)'::regprocedure);
  IF position(v_decl_old in v_definition)=0 OR position(v_balance_old in v_definition)=0
     OR position(v_calc_old in v_definition)=0 OR position(v_json_old in v_definition)=0
     OR position(v_explain_old in v_definition)=0 THEN
    RAISE EXCEPTION 'Campaign quote update markers not found; refusing rewrite';
  END IF;
  v_definition := replace(v_definition,v_decl_old,v_decl_new);
  v_definition := replace(v_definition,v_balance_old,v_balance_new);
  v_definition := replace(v_definition,v_calc_old,v_calc_new);
  v_definition := replace(v_definition,v_json_old,v_json_new);
  v_definition := replace(v_definition,v_explain_old,v_explain_new);
  EXECUTE v_definition;
END $$;
