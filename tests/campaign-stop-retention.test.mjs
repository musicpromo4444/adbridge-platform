import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/20261129074246_campaign_stop_retention_by_verified_delivery.sql", import.meta.url), "utf8");
const page = await readFile(new URL("../app/advertiser/campaigns/page.tsx", import.meta.url), "utf8");
const adminSettings = await readFile(new URL("../app/admin/settings/page.tsx", import.meta.url), "utf8");
const adminCampaigns = await readFile(new URL("../app/admin/campaigns/page.tsx", import.meta.url), "utf8");
const stopStatusMigration = await readFile(new URL("../supabase/migrations/20261129080730_route_campaign_pause_and_closure_through_confirmation.sql", import.meta.url), "utf8");
const customCpaMigration = await readFile(new URL("../supabase/migrations/20261129075500_count_custom_cpa_actions_for_retention.sql", import.meta.url), "utf8");
const commissionMigration = await readFile(new URL("../supabase/migrations/20261129075600_include_platform_commission_in_cancellation_retention.sql", import.meta.url), "utf8");

test("campaign cancellation retention is tiered by verified delivery progress", () => {
  for (const [threshold, percent] of [[20,30],[30,40],[40,50],[50,70],[60,80],[70,90],[80,100]]) {
    assert.match(migration, new RegExp(">=\\s*" + threshold + "[\\s\\S]*" + percent + "::numeric"));
  }
  assert.match(migration, /campaign_cancellation_retention_percent/);
  assert.match(commissionMigration, /commission_refund_amount/);
  assert.match(commissionMigration, /creator_payments_counted/);
  assert.match(commissionMigration, /target_after_creator/);
  assert.match(customCpaMigration, /source_table='cpa_conversion_events'[\s\S]*a\.verified=true and a\.risk_status='low'/i);
  assert.doesNotMatch(customCpaMigration, /source_table='cpa_conversion_events'[\s\S]*event_type='conversion'/i);
  assert.match(migration, /metric_status='verified'/);
  assert.match(migration, /a\.verified\s*=\s*true and a\.risk_status\s*=\s*'low'/i);
});

test("quote uses original funded amount for target retention and subtracts existing payout spend", () => {
  assert.match(migration, /target_retention := round\(funded\*fee_pct\/100,2\)/);
  assert.match(migration, /target_retention-spent/);
  assert.match(migration, /fee_amount := least\(available/);
  assert.match(migration, /refund_amount := greatest\(0,available-fee_amount\)/);
});

test("pause remains fee-free and UI presents verified delivery, retention and refund before confirmation", () => {
  assert.match(migration, /Pausing temporarily stops delivery[\s\S]*no refund or pause fee/i);
  assert.match(page, /VERIFIED DELIVERY/);
  assert.match(page, /RETENTION TARGET/);
  assert.match(page, /PLATFORM COMMISSION ALREADY RETAINED/);
  assert.match(page, /COMMISSION REFUND/);
  assert.match(page, /Already-paid creator payouts exceed this tier/);
  assert.match(page, /ADDITIONAL RETENTION/);
  assert.match(page, /ESTIMATED REFUND/);
  assert.match(page, /No, keep the current campaign status/);
  assert.match(page, /Cancellation retention tiers/);
  assert.match(adminSettings, /Verified delivery retention tiers/);
  assert.match(adminSettings, /These tiers are fixed and cannot be manually overridden/);
  assert.match(adminCampaigns, /Close with refund review/);
  assert.match(adminCampaigns, /process-campaign-refund/);
  assert.match(stopStatusMigration, /confirm_campaign_stop for pause or closure/);
  assert.doesNotMatch(adminSettings, /Campaign closure fee \(%\)/);
});
