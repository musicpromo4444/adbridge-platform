import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("advertiser campaign creation persists a validated audience country", () => {
  const form = read("../app/advertiser/new/details/details-client.tsx");
  const payment = read("../app/advertiser/new/payment/payment-client.tsx");
  const fund = read("../app/advertiser/fund/fund-client.tsx");
  const migration = read("../supabase/migrations/20261208000100_adbridge_advertiser_target_country.sql");

  assert.match(form, /Target country/);
  assert.match(form, /targetCountry/);
  assert.match(payment, /targetCountry/);
  assert.match(fund, /p_target_country:\s*targetCountry/);
  assert.match(migration, /campaigns_target_country_iso2_check/);
  assert.match(migration, /save_campaign_target_country/);
});

test("public ad serving uses trusted edge geolocation, never a browser country parameter", () => {
  const serve = read("../supabase/functions/serve-ad/index.ts");
  const track = read("../supabase/functions/track-ad-event/index.ts");

  assert.match(serve, /x-vercel-ip-country/);
  assert.match(serve, /cf-ipcountry/);
  assert.match(serve, /campaign\.target_country!==visitorCountry/);
  assert.doesNotMatch(serve, /searchParams\.get\(["']country["']\)/);
  assert.match(track, /const country = req\.headers\.get\("x-vercel-ip-country"\)/);
});

test("country-targeted placement settlement and cancellation use verified matching events", () => {
  const settlement = read("../supabase/migrations/20261208000200_adbridge_country_targeted_placement_delivery.sql");
  const stopQuote = read("../supabase/migrations/20261208000300_adbridge_country_aware_campaign_stop_quotes.sql");

  assert.match(settlement, /upper\(coalesce\(new\.country/);
  assert.match(settlement, /join public\.ad_placement_events e on e\.id=a\.source_row_id/);
  assert.match(stopQuote, /Social post metrics are aggregate and cannot be attributed to a country/);
  assert.match(stopQuote, /upper\(coalesce\(e\.country/);
});

test("country-targeted performance campaigns are restricted to geo-verifiable placements", () => {
  const migration = read("../supabase/migrations/20261208001000_adbridge_validate_country_performance_platforms.sql");
  const payment = read("../app/advertiser/new/payment/payment-client.tsx");
  const edit = read("../app/advertiser/campaigns/[id]/edit/page.tsx");
  assert.match(migration, /Country-targeted performance campaigns require website\/app placements/);
  assert.match(payment, /countryVerifiedPlatforms/);
  assert.match(payment, /Country-targeted performance pricing requires/);
  assert.match(edit, /Country-targeted performance pricing requires/);
});

test("country-targeted campaigns complete at the verified audience target", () => {
  const migration = read("../supabase/migrations/20261208000900_adbridge_complete_campaign_on_target.sql");
  assert.match(migration, /c\.target_country is null/);
  assert.match(migration, /upper\(coalesce\(e\.country/);
  assert.match(migration, /v_delivered>=v_target/);
  assert.match(migration, /completion_reason='target_reached'/);
});

test("pending refunds are reserved in advertiser budgets and shown separately", () => {
  const page = read("../app/advertiser/budget/page.tsx");
  const migration = read("../supabase/migrations/20261208000400_adbridge_reserve_pending_refunds_in_budget.sql");

  assert.match(page, /p\.type === "refund" && p\.status === "pending"/);
  assert.match(page, /confirmed - refunded - refundPending - committed/);
  assert.match(page, /REFUNDS AWAITING PROCESSING/);
  assert.match(migration, /''pending'',''held'',''released'',''refunded''/);
});

test("advertiser analytics separates social aggregate views from country-verified placement views", () => {
  const page = read("../app/advertiser/analytics/page.tsx");
  const results = read("../app/advertiser/results/results-client.tsx");
  const migration = read("../supabase/migrations/20261208000600_adbridge_country_aware_advertiser_analytics.sql");

  assert.match(page, /Social platform views \(aggregate\)/);
  assert.match(page, /target_country_verified_views/);
  assert.match(results, /TARGET-COUNTRY VERIFIED PLACEMENT VIEWS/);
  assert.match(migration, /target_country_verified_views/);
});
