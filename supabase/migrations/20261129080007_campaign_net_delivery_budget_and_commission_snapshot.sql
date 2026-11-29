ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS platform_commission_rate numeric(5,2),
  ADD COLUMN IF NOT EXISTS platform_fee_amount numeric(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS net_delivery_budget numeric(18,2) NOT NULL DEFAULT 0;

ALTER TABLE public.campaigns
  ADD CONSTRAINT campaigns_platform_commission_rate_range
  CHECK (platform_commission_rate IS NULL OR (platform_commission_rate >= 0 AND platform_commission_rate <= 100));
ALTER TABLE public.campaigns
  ADD CONSTRAINT campaigns_platform_fee_amount_nonnegative
  CHECK (platform_fee_amount >= 0);
ALTER TABLE public.campaigns
  ADD CONSTRAINT campaigns_net_delivery_budget_nonnegative
  CHECK (net_delivery_budget >= 0);

-- Existing campaigns retain their original full delivery budget. Commission
-- snapshots apply only when a new checkout is initialized.
UPDATE public.campaigns
SET platform_commission_rate=0,platform_fee_amount=0,
    net_delivery_budget=greatest(coalesce(max_budget,0),0)
WHERE status IN ('funded','active','paused','completed','closed')
  AND platform_commission_rate IS NULL;
