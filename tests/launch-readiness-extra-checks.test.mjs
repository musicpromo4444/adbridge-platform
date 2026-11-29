import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/20261129075000_extend_admin_launch_readiness_checks.sql", import.meta.url), "utf8");

test("launch readiness is extended with admin access, retention policy and FK index checks", () => {
  assert.match(migration, /admin_definer_execute/);
  assert.match(migration, /campaign_retention_policy/);
  assert.match(migration, /foreign_key_indexes/);
  assert.match(migration, /has_function_privilege\('anon'/);
  assert.match(migration, /campaign_cancellation_retention_percent/);
  assert.match(migration, /pg_constraint/);
  assert.match(migration, /pg_index/);
  assert.match(migration, /pg_get_functiondef\('public\.admin_launch_readiness\(\)'::regprocedure\)/);
});
