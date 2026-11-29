import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/20261129073812_index_remaining_foreign_key_columns.sql", import.meta.url), "utf8");

test("remaining foreign-key indexes are included in the migration", () => {
  for (const index of [
    "adbridge_paystack_refund_attempts_funding_payment_id_idx",
    "campaign_stop_fee_policy_updated_by_idx",
    "creator_campaign_test_acknowledgements_creator_id_idx",
    "metric_verifications_reviewed_by_idx",
    "notifications_reference_id_idx",
    "publisher_tracking_secrets_revoked_by_idx",
  ]) assert.ok(migration.includes(index), "missing index " + index);
  assert.equal((migration.match(/CREATE INDEX IF NOT EXISTS/g) || []).length, 6);
});
