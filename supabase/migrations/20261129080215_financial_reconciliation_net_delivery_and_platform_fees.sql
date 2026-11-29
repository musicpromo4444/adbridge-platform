-- Financial reconciliation reports net delivery budgets, platform commissions,
-- cancellation retention, and refunds pending or confirmed.
DO $$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  v_definition:=pg_get_functiondef('public.admin_financial_reconciliation()'::regprocedure);
  v_old:=$old$
      coalesce(sum(cp.amount) filter (
        where cp.type='creator_payment' and cp.status in ('pending','held','released')
      ),0)::numeric(18,2) as committed_creator_payouts,
$old$;
  v_new:=$new$
      coalesce(c.net_delivery_budget,0)::numeric(18,2) as net_delivery_budget,
      coalesce(sum(cp.amount) filter (
        where cp.type='platform_fee' and cp.status in ('pending','held','released')
      ),0)::numeric(18,2) as platform_fee_total,
      coalesce(sum(cp.amount) filter (
        where cp.type='platform_fee' and cp.status='released'
      ),0)::numeric(18,2) as platform_fee_released,
      coalesce(sum(cp.amount) filter (
        where cp.type='platform_fee' and cp.status in ('pending','held')
      ),0)::numeric(18,2) as platform_fee_held,
      coalesce(sum(cp.amount) filter (
        where cp.type='platform_fee' and cp.provider='AdBridge cancellation fee' and cp.status in ('pending','held','released')
      ),0)::numeric(18,2) as cancellation_retention_total,
      coalesce(sum(cp.amount) filter (
        where cp.type='refund' and cp.status='pending'
      ),0)::numeric(18,2) as refunds_pending,
      coalesce(sum(cp.amount) filter (
        where cp.type='refund' and cp.status in ('held','released','refunded')
      ),0)::numeric(18,2) as refunds_confirmed,
      coalesce(sum(cp.amount) filter (
        where cp.type='refund' and cp.status in ('pending','held','released','refunded')
      ),0)::numeric(18,2) as refunds_total,
      coalesce(sum(cp.amount) filter (
        where cp.type='creator_payment' and cp.status in ('pending','held','released')
      ),0)::numeric(18,2) as committed_creator_payouts,
$new$;
  IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'financial ledger CTE marker not found'; END IF;
  v_definition:=replace(v_definition,v_old,v_new);

  v_old:='group by c.id,c.name,c.status,c.max_budget,c.funded_amount';
  v_new:='group by c.id,c.name,c.status,c.max_budget,c.funded_amount,c.net_delivery_budget';
  IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'financial group-by marker not found'; END IF;
  v_definition:=replace(v_definition,v_old,v_new);

  v_old:='round(committed_creator_payouts-greatest(least(max_budget,campaign_funded_amount)-ledger_refunds,0),2) as payout_overrun';
  v_new:='round(committed_creator_payouts-greatest(least(net_delivery_budget,campaign_funded_amount)-ledger_refunds,0),2) as payout_overrun';
  IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'net payout overrun marker not found'; END IF;
  v_definition:=replace(v_definition,v_old,v_new);

  v_old:='    ''refund_ledger_total'',coalesce(sum(amount) filter(where type=''refund'' and status in (''held'',''released'')),0),';
  v_new:=$new$    'refund_ledger_total',coalesce(sum(amount) filter(where type='refund' and status in ('held','released')),0),
    'refunds_pending',coalesce(sum(amount) filter(where type='refund' and status='pending'),0),
    'refunds_confirmed',coalesce(sum(amount) filter(where type='refund' and status in ('held','released','refunded')),0),
    'refunds_total',coalesce(sum(amount) filter(where type='refund' and status in ('pending','held','released','refunded')),0),
    'platform_fees_total',coalesce(sum(amount) filter(where type='platform_fee' and status in ('pending','held','released')),0),
    'platform_fees_released',coalesce(sum(amount) filter(where type='platform_fee' and status='released'),0),
    'platform_fees_held',coalesce(sum(amount) filter(where type='platform_fee' and status in ('pending','held')),0),
    'cancellation_retention_total',coalesce(sum(amount) filter(where type='platform_fee' and provider='AdBridge cancellation fee' and status in ('pending','held','released')),0),$new$;
  IF position(v_old in v_definition)=0 THEN RAISE EXCEPTION 'financial totals marker not found'; END IF;
  v_definition:=replace(v_definition,v_old,v_new);
  EXECUTE v_definition;
END $$;
