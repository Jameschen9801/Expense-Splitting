import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateBudget, readBudget, saveBudget } from './budgets';
import { expandSchedule, addMonthsToDate, scheduledDescription } from './recurring';
import { convertToTwd, formatForeignNote, mergeForeignNote } from './currency';
import { confidentHabitSuggestion } from './merchantSuggestions';
import { previousPeriod, summarizePersonalComparison } from './personalFinance';
import { bankDraftExpense, defaultBankTags } from './bankInbox';
import type { BankDraft, Group } from '../types';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
  };
}

test('預算儲存、讀取與進度評估（含日均可花金額）', () => {
  const store = memoryStorage();
  saveBudget(store, '123456', { monthly: 20000, categories: { food: 8000 } });
  const loaded = readBudget(store, '123456');
  assert.equal(loaded.monthly, 20000);
  assert.equal(loaded.categories?.food, 8000);

  const ok = evaluateBudget(20000, 1000000, '2026-12', '2026-12-22');
  assert.equal(ok.status, 'ok');
  assert.equal(ok.daysLeft, 10);
  assert.equal(ok.dailyAllowanceCents, 100000); // 10000 / 10 = 1000 NT$

  const warn = evaluateBudget(20000, 1700000, '2026-12', '2026-12-22');
  assert.equal(warn.status, 'warn');

  const over = evaluateBudget(20000, 2200000, '2026-12', '2026-12-22');
  assert.equal(over.status, 'over');
  assert.equal(over.remainingCents, -200000);
  assert.equal(over.dailyAllowanceCents, 0);
});

test('每月重複與分期展開正確處理月底日期與整數分尾差', () => {
  assert.equal(addMonthsToDate('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonthsToDate('2024-01-31', 1), '2024-02-29');
  assert.equal(addMonthsToDate('2026-01-31', 2), '2026-03-31');

  const monthly = expandSchedule('2026-01-31', 500, 'monthly', 3);
  assert.deepEqual(monthly.map(e => [e.date, e.amount]), [
    ['2026-01-31', 500],
    ['2026-02-28', 500],
    ['2026-03-31', 500],
  ]);

  const inst = expandSchedule('2026-01-15', 100, 'installment', 3);
  assert.deepEqual(inst.map(e => e.amount), [33.34, 33.33, 33.33]);
  assert.equal(Math.round(inst.reduce((s, e) => s + e.amount * 100, 0)), 10000);
  assert.equal(scheduledDescription('手機分期', inst[0], 'installment'), '手機分期 （第 1/3 期）');
});

test('外幣換算與原幣備註合併不重複堆疊', () => {
  assert.equal(convertToTwd(3500, 0.215), 752.5);
  assert.equal(convertToTwd(-10, 0.215), null);
  const n1 = formatForeignNote('JPY', 3500, 0.215);
  assert.equal(n1, '原幣 JPY 3,500（匯率 0.215）');
  const merged = mergeForeignNote('拉麵\n原幣 JPY 1,000（匯率 0.21）', n1);
  assert.equal(merged, '拉麵\n原幣 JPY 3,500（匯率 0.215）');
});

test('高信心歷史慣例可直接回傳分類而不必呼叫 Gemini', () => {
  assert.equal(confidentHabitSuggestion('統一超商', [{ category: 'food', count: 2 }]), null);
  assert.equal(confidentHabitSuggestion('好市多', [{ category: 'food', count: 3 }, { category: 'household', count: 2 }]), null);
  assert.deepEqual(confidentHabitSuggestion('台灣中油', [{ category: 'transport', count: 4 }, { category: 'other', count: 1 }]), {
    category: 'transport',
    desc: '台灣中油',
  });
});

test('個人統計較上月與較去年同期比較', () => {
  assert.equal(previousPeriod('2026-01'), '2025-12');
  assert.equal(previousPeriod('2026'), '2025');
  const group: Group = {
    kind: 'personal', code: '123456', name: '個人', members: ['我'], transfers: [], createdAt: 1,
    expenses: [
      { id: 'e1', desc: '午餐', amount: 1000, payer: '我', participants: ['我'], splitMode: 'equal', date: '2026-11-05', createdAt: 1, category: 'food' },
      { id: 'e2', desc: '午餐', amount: 1200, payer: '我', participants: ['我'], splitMode: 'equal', date: '2026-12-05', createdAt: 2, category: 'food' },
    ],
  };
  const cmp = summarizePersonalComparison(group, '2026-12', '2026-12-19');
  assert.equal(cmp.previousPeriod, '2026-11');
  assert.equal(cmp.expense.percent, 20);
  assert.equal(cmp.categoryDeltas.food?.percent, 20);
});

test('銀行通知確認自動帶入卡片與 LINE Pay 付款標籤', () => {
  const draft: BankDraft = {
    id: 'ebank_1', desc: '銀行消費（待補說明）', amount: 250, payer: '我', participants: ['我'],
    splitMode: 'equal', date: '2026-12-19', createdAt: 1, category: 'other', bank: 'Richart', last4: '1234',
  };
  assert.deepEqual(defaultBankTags(draft, true), ['Richart 末1234', 'LINE Pay']);
  const expense = bankDraftExpense(draft, {
    desc: '星巴克', amount: '250', date: '2026-12-19', payer: '我', participants: ['我'],
    splitMode: 'equal', customShares: {}, category: 'food',
  }, { linePayMatched: true });
  assert.deepEqual(expense.tags, ['Richart 末1234', 'LINE Pay']);
});
