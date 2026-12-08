import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("completed campaigns credit unused net delivery budget to advertiser wallet once", () => {
  const migration = read("../supabase/migrations/20261208000700_adbridge_advertiser_wallet_surplus.sql");
  assert.match(migration, /create table if not exists public\.advertiser_wallet_transactions/);
  assert.match(migration, /new\.net_delivery_budget/);
  assert.match(migration, /type = 'creator_payment'/);
  assert.match(migration, /type = 'refund'/);
  assert.match(migration, /on conflict do nothing/);
  assert.match(migration, /campaign_completion_wallet_credit/);
  assert.match(migration, /get_my_advertiser_wallet_summary/);
});

test("campaign budget exhaustion uses the net delivery budget after commission", () => {
  const migration = read("../supabase/migrations/20261208000800_adbridge_reconcile_net_delivery_budget.sql");
  const replacement = migration.split("v_new text := $new$")[1]?.split("$new$")[0] || "";
  assert.match(replacement, /v_campaign\.net_delivery_budget/);
  assert.doesNotMatch(replacement, /v_campaign\.max_budget/);
});

test("advertiser dashboard and wallet page display the ledger balance", () => {
  const dashboard = read("../app/advertiser/page.tsx");
  const wallet = read("../app/advertiser/wallet/page.tsx");
  assert.match(dashboard, /get_my_advertiser_wallet_summary/);
  assert.match(dashboard, /ADVERTISER WALLET/);
  assert.match(wallet, /get_my_advertiser_wallet_summary/);
  assert.match(wallet, /advertiser_wallet_transactions/);
  assert.match(wallet, /Unused net delivery funds/);
});
