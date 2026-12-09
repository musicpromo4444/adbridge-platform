import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const pagePath = new URL("../app/creator/submit/submit-client.tsx", import.meta.url);

test("creator post formats map to supported parent-platform metric providers", async () => {
  const page = await readFile(pagePath, "utf8");
  assert.match(page, /function canonicalTrackingPlatform\(value: string\)/);
  assert.match(page, /normalized\.startsWith\("instagram"\)\) return "instagram"/);
  assert.match(page, /normalized\.startsWith\("youtube"\)\) return "youtube"/);
  assert.match(page, /normalized\.startsWith\("facebook"\)\) return "facebook"/);
  assert.match(page, /normalized === "twitter"\) return "x"/);
  assert.match(page, /p_tracking_platform: canonicalTrackingPlatform\(platform\)/);
});
