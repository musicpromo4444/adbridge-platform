do $$
declare v_definition text;
begin
 v_definition:=pg_get_functiondef('public.admin_launch_readiness()'::regprocedure);
 v_definition:=replace(v_definition,'Verified publisher events create idempotent campaign payment ledger entries and update payable assessments','Verified Creator website/app events create idempotent campaign payment ledger entries and update payable assessments');
 v_definition:=replace(v_definition,'Publisher, submission, campaign, funding, CPM payout and withdrawal','Creator placement, submission, campaign, funding, CPM payout and withdrawal');
 execute v_definition;
end $$;