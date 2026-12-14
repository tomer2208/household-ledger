// Run: node --test supabase/functions/capture/token.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { extractToken, keyTail } from "./token.ts";

const KEY = "hl_hh_" + "0123456789abcdef".repeat(3);

test("finds the key however it was pasted", () => {
  for (const v of [
    KEY,
    ` ${KEY}\n`,
    `Bearer ${KEY}`,
    `"${KEY}"`,
    `Key: ${KEY}`,
    `‏${KEY}⁩`,
    "H" + KEY.slice(1),
    KEY.toUpperCase(),
    KEY.slice(0, 20) + " " + KEY.slice(20),
  ]) {
    assert.deepEqual(extractToken(v), { token: KEY, found: true }, JSON.stringify(v));
  }
});

test("takes the first place that has a key", () => {
  assert.deepEqual(extractToken(null, "", KEY), { token: KEY, found: true });
});

test("tells nothing from something else", () => {
  assert.deepEqual(extractToken(null, "", "  "), { token: "", found: false });
  assert.deepEqual(extractToken("Bearer"), { token: "", found: false });
  assert.deepEqual(extractToken("hl_hh_123"), { token: "hl_hh_123", found: false });
});

test("tail is the last four", () => {
  assert.equal(keyTail(KEY), "cdef");
});
