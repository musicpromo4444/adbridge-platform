-- Prevent concurrent checkout sessions from creating multiple pending
-- funding ledger entries for the same campaign.
CREATE UNIQUE INDEX IF NOT EXISTS campaign_payments_one_pending_funding_per_campaign_idx
ON public.campaign_payments(campaign_id)
WHERE type='funding' AND status='pending';
