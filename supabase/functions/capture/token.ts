// The key a Shortcut sends, found wherever it sits in what was pasted: with "Bearer", quotes,
// "Key:" before it, a line break, invisible characters, or capital letters (iOS sometimes
// capitalises the first letter of a field). Returns "" when nothing was sent, and the cleaned
// text itself when it holds no key, so the caller can tell "empty" from "something else".
export const TOKEN_RE = /hl_(?:dev|hh)_[0-9a-f]{48}/;

export function extractToken(...candidates: unknown[]): { token: string; found: boolean } {
  let first = "";
  for (const v of candidates) {
    if (typeof v !== "string") continue;
    const cleaned = v.replace(/[\s​-‏‪-‮⁠-⁩﻿]/g, "").toLowerCase();
    const m = cleaned.match(TOKEN_RE);
    if (m) return { token: m[0], found: true };
    const rest = cleaned.replace(/^bearer/, "");
    if (!first && rest) first = rest;
  }
  return { token: first, found: false };
}

// The last four characters, to compare with the key the app shows; never the whole key.
export const keyTail = (token: string) => token.slice(-4);
