-- Realtime earnings, payout request, and payout notification refreshes.
alter publication supabase_realtime
  add table public.creator_withdrawals,
             public.creator_withdrawal_notifications;
