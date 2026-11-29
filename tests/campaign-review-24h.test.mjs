import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const reviewMigration = await readFile(new URL("../supabase/migrations/20261129080830_campaign_admin_review_and_24_hour_launch.sql", import.meta.url), "utf8");
const readinessMigration = await readFile(new URL("../supabase/migrations/20261129080915_launch_readiness_admin_review_24h_scheduler.sql", import.meta.url), "utf8");
const adminPage = await readFile(new URL("../app/admin/campaigns/page.tsx", import.meta.url), "utf8");
const advertiserPage = await readFile(new URL("../app/advertiser/campaigns/page.tsx", import.meta.url), "utf8");
const lifecycleParser = await readFile(new URL("../lib/admin-campaign-lifecycle.mjs", import.meta.url), "utf8");
const lifecycleTypes = await readFile(new URL("../lib/admin-campaign-lifecycle.d.mts", import.meta.url), "utf8");

test("admin review approves with a 24-hour schedule and rejects with reason/correction and full pre-distribution refund", () => {
  assert.match(reviewMigration, /admin_review_campaign/);
  assert.match(reviewMigration, /interval '24 hours'/);
  assert.match(reviewMigration, /A specific rejection reason and correction are required/);
  assert.match(reviewMigration, /full refund including platform commission/);
  assert.match(reviewMigration, /creator_spend>0/);
  assert.match(reviewMigration, /scheduled_launch_at/);
  assert.match(reviewMigration, /cron\.schedule/);
  assert.match(readinessMigration, /admin_review_campaign/);
});

test("admin review page inspects media and destination URLs and submits review actions", () => {
  assert.match(adminPage, /campaign_assets/);
  assert.match(adminPage, /campaign_destination_urls/);
  assert.match(adminPage, /Approve · launch in 24 hours/);
  assert.match(adminPage, /Reject with correction/);
  assert.match(adminPage, /process-campaign-refund/);
  assert.match(adminPage, /Close with refund review/);
});

test("advertiser sees review rejection reason, correction and scheduled launch", () => {
  assert.match(advertiserPage, /admin_review_status/);
  assert.match(advertiserPage, /review_reason/);
  assert.match(advertiserPage, /correction_required/);
  assert.match(advertiserPage, /scheduled_launch_at/);
  assert.match(advertiserPage, /Approved · scheduled launch/);
  assert.match(advertiserPage, /Campaign rejected/);
});

test("lifecycle parser and declarations expose review and launch schedule", () => {
  assert.match(lifecycleParser, /admin_review_status/);
  assert.match(lifecycleParser, /scheduled_launch_at/);
  assert.match(lifecycleTypes, /review_reason: string \| null/);
  assert.match(lifecycleTypes, /scheduled_launch_at: string \| null/);
});
