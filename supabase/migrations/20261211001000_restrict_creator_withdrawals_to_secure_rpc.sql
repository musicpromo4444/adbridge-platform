drop policy if exists "creator withdrawals own insert" on public.creator_withdrawals;

comment on table public.creator_withdrawals is
  'Withdrawal rows are created only through the request_creator_withdrawal security-definer RPC so FX, minimums, fees, payout details and available balance are checked atomically.';