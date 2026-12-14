import { envelope } from './tokens';

// K1, direction D (design-system/finpace/MASTER.md): every budget is an envelope in one of three
// states, said in words. Fine up to 80% of the budget, close to the limit from 80%, over past it.
// Nothing about pace: the pace is a sentence ("at this rate it runs out on the 18th"), see runsOutOn.

export type EnvelopeState = 'none' | 'ok' | 'close' | 'over';

export type EnvelopeStatus =
  | { state: 'none'; spent: number }
  | { state: 'ok' | 'close' | 'over'; spent: number; cap: number; left: number; pct: number };

export function envelopeStatus(cap: number | null | undefined, spent: number): EnvelopeStatus {
  if (cap == null || cap <= 0) return { state: 'none', spent };
  const left = cap - spent;
  const pct = (spent * 100) / cap;
  const state = left < 0 ? 'over' : pct >= envelope.closeAt ? 'close' : 'ok';
  return { state, spent, cap, left, pct };
}

// The day of the month an envelope empties at the rate so far, when that's before the month
// ends. Only said while the envelope is still fine: once it's close or over, the words say it.
// `day` is today's day of the month (1-based), `days` the month's length.
export function runsOutOn(cap: number | null | undefined, spent: number, day: number, days: number): number | null {
  const st = envelopeStatus(cap, spent);
  if (st.state !== 'ok' || spent <= 0 || day < 1) return null;
  const perDay = spent / day;
  const on = Math.ceil(st.cap / perDay);
  return on > day && on < days ? on : null;
}

// Whole shekels on envelopes and the month's total (F3): never round "what's left" up past
// what's really there, and never round an overspend down to nothing.
export function wholeUnits(minor: number) {
  return minor >= 0 ? Math.floor(minor / 100) * 100 : -Math.ceil(-minor / 100) * 100;
}

// What periodic bills do to an envelope this month, for one line on its card: part of the budget
// set aside for bills still to come (with the budget it came out of and the first due month), or
// money saved up for bills due now coming back in. Without it, "₪0 of ₪97" read as if the
// budget were ₪97.
export type FundNote =
  | { kind: 'aside'; amount: number; budget: number; due: string }
  | { kind: 'released'; amount: number };

export function fundNote(c: {
  base_cap: number | null;
  carry: number;
  reserve: number;
  funds: { reserve: number; due_month: string | null }[];
}): FundNote | null {
  if (c.reserve < 0) {
    const due = c.funds
      .filter((f) => f.reserve < 0 && f.due_month)
      .map((f) => f.due_month!)
      .sort()[0];
    return due ? { kind: 'aside', amount: -c.reserve, budget: (c.base_cap ?? 0) + c.carry, due } : null;
  }
  if (c.reserve > 0) return { kind: 'released', amount: c.reserve };
  return null;
}
