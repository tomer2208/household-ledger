/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { envelopeHistory, historyMonths, monthReview } from './history';

test('historyMonths: up to three before, not before the household, its partial first month dropped', () => {
  assert.deepEqual(historyMonths('2026-12-01', '2026-01-01'), ['2026-11-01', '2026-10-01', '2026-09-01']);
  assert.deepEqual(historyMonths('2027-01-01', '2026-01-01', 2), ['2026-12-01', '2026-11-01']);
  assert.deepEqual(historyMonths('2026-12-01', '2026-10-01'), ['2026-11-01']);
  assert.deepEqual(historyMonths('2026-12-01', '2026-11-01'), ['2026-11-01']);
  assert.deepEqual(historyMonths('2026-12-01', '2026-12-01'), []);
});

test('envelopeHistory: fixed as now + usual other spending, rounded up to ₪50', () => {
  const months = ['2026-11-01', '2026-10-01'];
  const row = (category_id: string, budget_month: string, amount: number, rule: string | null = null) => ({
    category_id, budget_month, amount_base_minor: amount, recurring_rule_id: rule,
  });
  const h = envelopeHistory(
    [
      row('food', '2026-11-01', 60000),
      row('food', '2026-10-01', 50000),
      row('food', '2026-09-01', 99999), // not a month learned from
      row('bills', '2026-11-01', 150500, 'r1'),
      row('bills', '2026-11-01', 4000),
    ],
    months,
    new Map([['bills', 75300], ['subs', 41900]]),
  );
  assert.deepEqual(h.get('food'), { last: 60000, avg: 55000, suggested: 55000 });
  // 753 fixed + 20 usual = 773 → 800
  assert.deepEqual(h.get('bills'), { last: 154500, avg: 77250, suggested: 80000 });
  // fixed only, nothing spent yet
  assert.deepEqual(h.get('subs'), { last: 0, avg: 0, suggested: 45000 });
  assert.equal(h.get('none'), undefined);
});

test('envelopeHistory: counts from the first month the envelope was used', () => {
  const months = ['2026-11-01', '2026-10-01', '2026-09-01'];
  const row = (budget_month: string, amount: number) => ({ category_id: 'fuel', budget_month, amount_base_minor: amount, recurring_rule_id: null });
  // nothing before November: November alone
  assert.deepEqual(envelopeHistory([row('2026-11-01', 85600)], months, new Map()).get('fuel'), { last: 85600, avg: 85600, suggested: 90000 });
  // used in September, nothing in October: a real ₪0 month, all three count
  assert.deepEqual(envelopeHistory([row('2026-11-01', 60000), row('2026-09-01', 30000)], months, new Map()).get('fuel'), {
    last: 60000, avg: 30000, suggested: 30000,
  });
});

test('envelopeHistory: no months yet, only fixed payments suggest', () => {
  const h = envelopeHistory([], [], new Map([['bills', 75300]]));
  assert.deepEqual(h.get('bills'), { last: null, avg: null, suggested: 80000 });
});

test('monthReview: over most first, under with room to spare', () => {
  const r = monthReview([
    { category_id: 'a', name: 'Food', cap: 60000, spent: 72000 },
    { category_id: 'b', name: 'Dog', cap: 20000, spent: 31400 },
    { category_id: 'c', name: 'Health', cap: 30000, spent: 5000 },
    { category_id: 'd', name: 'Fun', cap: 25000, spent: 24000 },
    { category_id: 'e', name: 'Other', cap: 0, spent: 3000 },
  ]);
  assert.deepEqual(r.over.map((x) => [x.id, x.by]), [['a', 12000], ['b', 11400]]);
  assert.deepEqual(r.under.map((x) => [x.id, x.left]), [['c', 25000]]);
  assert.equal(r.spent, 135400);
  assert.equal(r.cap, 135000);
});
