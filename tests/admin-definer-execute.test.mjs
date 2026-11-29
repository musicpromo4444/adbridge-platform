import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/20261129073811_restrict_admin_definer_function_execute.sql", import.meta.url), "utf8");

test("admin SECURITY DEFINER RPCs revoke PUBLIC and anonymous execution but retain authenticated admin callers", () => {
  assert.match(migration, /REVOKE EXECUTE ON FUNCTION[\s\S]*FROM PUBLIC/i);
  assert.match(migration, /REVOKE EXECUTE ON FUNCTION[\s\S]*FROM anon/i);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION[\s\S]*TO authenticated, service_role/i);
  assert.match(migration, /p\.prosecdef/);
  assert.match(migration, /p\.proname LIKE 'admin_%'/);
});
