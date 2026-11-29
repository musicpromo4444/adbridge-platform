-- Add covering indexes for the remaining uncovered foreign-key columns.
-- These support joins and deletes/updates on referenced records.
CREATE INDEX IF NOT EXISTS adbridge_paystack_refund_attempts_funding_payment_id_idx
  ON public.adbridge_paystack_refund_attempts(funding_payment_id);
CREATE INDEX IF NOT EXISTS campaign_stop_fee_policy_updated_by_idx
  ON public.campaign_stop_fee_policy(updated_by);
CREATE INDEX IF NOT EXISTS creator_campaign_test_acknowledgements_creator_id_idx
  ON public.creator_campaign_test_acknowledgements(creator_id);
CREATE INDEX IF NOT EXISTS metric_verifications_reviewed_by_idx
  ON public.metric_verifications(reviewed_by);
CREATE INDEX IF NOT EXISTS notifications_reference_id_idx
  ON public.notifications(reference_id);
CREATE INDEX IF NOT EXISTS publisher_tracking_secrets_revoked_by_idx
  ON public.publisher_tracking_secrets(revoked_by);
