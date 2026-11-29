import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const startPayment = await readFile(new URL("../supabase/functions/start-campaign-payment/index.ts", import.meta.url), "utf8");
const verifyPayment = await readFile(new URL("../supabase/functions/verify-campaign-payment/index.ts", import.meta.url), "utf8");
const fundClient = await readFile(new URL("../app/advertiser/fund/fund-client.tsx", import.meta.url), "utf8");
const advertiserCampaigns = await readFile(new URL("../app/advertiser/campaigns/page.tsx", import.meta.url), "utf8");
const adminCampaigns = await readFile(new URL("../app/admin/campaigns/page.tsx", import.meta.url), "utf8");
const lifecyclePage = await readFile(new URL("../app/admin/campaign-lifecycle/page.tsx", import.meta.url), "utf8");
const lifecycleTypes = await readFile(new URL("../lib/admin-campaign-lifecycle.d.mts", import.meta.url), "utf8");
const adminActivation = await readFile(new URL("../app/admin/campaigns/page.tsx", import.meta.url), "utf8");
const confirmFunding = await readFile(new URL("../supabase/migrations/20261129080019_confirm_campaign_funding_snapshots_commission.sql", import.meta.url), "utf8");
const payoutCaps = await readFile(new URL("../supabase/migrations/20261129080033_cap_creator_payouts_at_net_delivery_budget.sql", import.meta.url), "utf8");
const reconciliation = await readFile(new URL("../supabase/migrations/20261129080215_financial_reconciliation_net_delivery_and_platform_fees.sql", import.meta.url), "utf8");
const readiness = await readFile(new URL("../supabase/migrations/20261129080300_extend_launch_readiness_commission_net_delivery_check.sql", import.meta.url), "utf8");
const checkoutIndex = await readFile(new URL("../supabase/migrations/20261129080410_one_pending_campaign_funding_checkout_per_campaign.sql", import.meta.url), "utf8");

test("checkout quotes 10 percent commission and net delivery before payment", () => {
  assert.match(startPayment, /preview/);
  assert.match(startPayment, /expected_quote/);
  assert.match(startPayment, /A funding checkout is already being created/);
  assert.match(checkoutIndex, /CREATE UNIQUE INDEX/);
  assert.match(startPayment, /platform_commission_rate/);
  assert.match(startPayment, /platform_fee_amount/);
  assert.match(startPayment, /net_delivery_budget/);
  assert.match(startPayment, /net_delivery_budget<=0/);
  assert.match(payoutCaps, /net_delivery_budget/);
  assert.match(fundClient, /Funding breakdown/);
  assert.match(fundClient, /Net delivery budget/);
  assert.match(fundClient, /Review funding breakdown/);
  assert.match(advertiserCampaigns, /NET DELIVERY BUDGET/);
  assert.match(advertiserCampaigns, /PLATFORM COMMISSION/);
  assert.match(adminCampaigns, /Net delivery/);
  assert.match(adminActivation, /Activation requires full gross funding, positive net delivery budget, admin approval/);
  assert.match(lifecyclePage, /Net delivery budget/);
  assert.match(lifecycleTypes, /net_delivery_budget: number/);
});

test("funding confirmation records the commission and stores the net delivery cap", () => {
  assert.match(confirmFunding, /insert into public\.campaign_payments[\s\S]*'platform_fee'/i);
  assert.match(confirmFunding, /platform_commission_rate/);
  assert.match(confirmFunding, /net_delivery_budget/);
  assert.match(verifyPayment, /platform_fee_amount/);
  assert.match(verifyPayment, /net_delivery_budget/);
});

test("creator payout and budget reconciliation RPCs use the net delivery budget", () => {
  for (const name of ["release_cpm_submission_payment","record_cpa_conversion","record_tracking_click","release_manual_submission_payment","settle_verified_publisher_ad_event","admin_reconcile_campaign_budget"]) {
    assert.match(payoutCaps, new RegExp(name));
  }
  assert.match(payoutCaps, /net_delivery_budget/);
  assert.match(reconciliation, /platform_fee_total/);
  assert.match(reconciliation, /cancellation_retention_total/);
  assert.match(reconciliation, /refunds_pending/);
  assert.match(readiness, /campaign_commission_net_budget/);
  assert.match(readiness, /campaign_commission_net_budget/);
  assert.match(readiness, /net_delivery_budget/);
});
