// Budgets from the months before (P1-18): what each envelope usually takes, so a new month's
// budgets start from real spending instead of a guess, and a summary of the month that just
// closed. Pure functions; the app feeds them transactions and month closes.
import { addMonths } from './dates';

// The months to learn from: up to `n` before `current`, none before the household existed. The
// month it was created in is usually partial, so it only counts while there's nothing else.
export function historyMonths(current: string, firstMonth: string, n = 3): string[] {
  const out: string[] = [];
  let m = current;
  for (let i = 0; i < n; i++) {
    m = addMonths(m, -1);
    if (m < firstMonth) break;
    out.push(m);
  }
  return out.length > 1 ? out.filter((x) => x !== firstMonth) : out;
}

export type HistoryRow = {
  category_id: string;
  budget_month: string;
  amount_base_minor: number | null;
  recurring_rule_id: string | null;
};

export type EnvelopeHistory = {
  // spent in the last month learned from, and on average over all of them (fixed payments too)
  last: number | null;
  avg: number | null;
  // what to budget: fixed payments a month (as they are now) + the usual other spending, up to ₪50
  suggested: number | null;
};

const STEP = 5000; // ₪50
const upTo = (x: number) => Math.ceil(x / STEP) * STEP;

export function envelopeHistory(
  rows: HistoryRow[],
  months: string[],
  fixed: Map<string, number>,
): Map<string, EnvelopeHistory> {
  const spent = new Map<string, Map<string, number>>();
  const variable = new Map<string, number>();
  for (const r of rows) {
    if (!months.includes(r.budget_month)) continue;
    const x = r.amount_base_minor ?? 0;
    const per = spent.get(r.category_id) ?? new Map<string, number>();
    per.set(r.budget_month, (per.get(r.budget_month) ?? 0) + x);
    spent.set(r.category_id, per);
    // fixed payments count once, as they are now (fixedPerMonth), not as they were
    if (!r.recurring_rule_id) variable.set(r.category_id, (variable.get(r.category_id) ?? 0) + x);
  }
  const out = new Map<string, EnvelopeHistory>();
  for (const id of new Set([...spent.keys(), ...fixed.keys()])) {
    const per = spent.get(id);
    // counted from the first month the envelope was used: months before it weren't tracked yet,
    // not months it cost nothing (₪856 in November and nothing in October is ₪856, not ₪428).
    // Not for an envelope with fixed payments: a bill every two months has real empty months.
    const used = fixed.has(id) ? 0 : [...months].reverse().findIndex((m) => (per?.get(m) ?? 0) !== 0);
    const n = used < 0 ? months.length : months.length - used;
    const total = per ? [...per.values()].reduce((a, v) => a + v, 0) : 0;
    const usual = n ? Math.max(0, (variable.get(id) ?? 0) / n) : 0;
    const base = (fixed.get(id) ?? 0) + usual;
    out.set(id, {
      last: n ? (per?.get(months[0]) ?? 0) : null,
      avg: n ? Math.round(total / n) : null,
      suggested: base > 0 ? upTo(base) : null,
    });
  }
  return out;
}

// The month that just closed, envelope by envelope: which went over (most first) and which
// kept a good part of their budget (at least ₪50 and 30%), for the card at the start of a month.
export type MonthReview = {
  over: { id: string; name: string; by: number }[];
  under: { id: string; name: string; left: number }[];
  spent: number;
  cap: number;
};

export function monthReview(snapshot: { category_id: string; name: string; cap: number; spent: number }[]): MonthReview {
  const budgeted = snapshot.filter((c) => c.cap > 0);
  return {
    over: budgeted
      .filter((c) => c.spent > c.cap)
      .map((c) => ({ id: c.category_id, name: c.name, by: c.spent - c.cap }))
      .sort((a, b) => b.by - a.by),
    under: budgeted
      .filter((c) => c.cap - c.spent >= STEP && c.spent <= c.cap * 0.7)
      .map((c) => ({ id: c.category_id, name: c.name, left: c.cap - c.spent }))
      .sort((a, b) => b.left - a.left),
    spent: snapshot.reduce((a, c) => a + c.spent, 0),
    cap: budgeted.reduce((a, c) => a + c.cap, 0),
  };
}
