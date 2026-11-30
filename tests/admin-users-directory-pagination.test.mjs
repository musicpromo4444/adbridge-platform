import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const migration=readFileSync("supabase/migrations/20261130060000_admin_users_server_pagination.sql","utf8");
const page=readFileSync("app/admin/users/page.tsx","utf8");
test("admin directory RPC enforces admin and bounded page size",()=>{assert.match(migration,/security invoker/i);assert.match(migration,/p\.role = 'admin'/);assert.match(migration,/limit 50/i);assert.match(migration,/revoke all on function.*public, anon/i);assert.match(migration,/grant execute.*authenticated/i);});
test("admin directory query is server-side and role-filtered",()=>{assert.match(migration,/p_role_filter/);assert.match(migration,/p_search/);assert.match(page,/admin_list_profiles_page/);assert.match(page,/Previous/);assert.match(page,/Next/);});
test("admin UI reports query failures and does not show fake totals",()=>{assert.match(page,/Could not load users/);assert.match(page,/summary\?\.total\?\?"—"/);assert.match(page,/result\.summary/);});
test("role and verification updates remain secure RPC calls",()=>{assert.match(page,/admin_set_profile_role/);assert.match(page,/admin_set_creator_verified/);});
