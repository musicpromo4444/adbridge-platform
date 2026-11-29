import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const migration = await read("../supabase/migrations/20261129100000_normalize_legacy_publisher_profiles_to_creators.sql");
const sqlAssertions = await read("../supabase/tests/creator_role_normalization.sql");
const creatorDashboard = await read("../app/creator/page.tsx");
const advertiserDashboard = await read("../app/advertiser/page.tsx");

test("legacy publisher profiles are normalized only into Creator accounts", () => {
  assert.match(migration, /update public\.profiles\s+set role = 'creator'\s+where role = 'publisher'/i);
  assert.doesNotMatch(migration, /where role in/i);
  assert.doesNotMatch(migration, /set role = 'admin'/i);
});

test("Creator and Advertiser dashboards enforce their own account roles", () => {
  assert.match(creatorDashboard, /profileRes\.data\?\.role !== "creator"/);
  assert.match(advertiserDashboard, /profileResult\.data\?\.role !== "advertiser"/);
  assert.match(creatorDashboard, /Website & app placements/);
});

test("post-migration SQL assertion checks that the retired customer role is absent", () => {
  assert.match(sqlAssertions, /from public\.profiles\s+where role = 'publisher'/i);
  assert.match(sqlAssertions, /Legacy publisher profiles remain after Creator normalization/);
  assert.doesNotMatch(sqlAssertions, /insert\s+into|update\s+public\.profiles|delete\s+from/i);
});
