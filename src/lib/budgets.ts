import type { ExpenseCategory } from '../types';
import { categories } from './categories';
import { utils } from './utils';

export type LedgerBudget = {
  monthly?: number;
  categories?: Partial<Record<ExpenseCategory, number>>;
};

export const budgetStorageKey = (code: string) => `warikan_budgets_v1_${code}`;
const categorySet = new Set<string>(categories.map(item => item.id));

const validAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1e9;

export function sanitizeBudget(raw: unknown): LedgerBudget {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const data = raw as Record<string, unknown>;
  const result: LedgerBudget = {};
  if (validAmount(data.monthly)) result.monthly = utils.fromCents(utils.toCents(data.monthly));
  if (data.categories && typeof data.categories === 'object' && !Array.isArray(data.categories)) {
    const cleaned: Partial<Record<ExpenseCategory, number>> = {};
    for (const [key, value] of Object.entries(data.categories)) {
      if (categorySet.has(key) && validAmount(value)) {
        cleaned[key as ExpenseCategory] = utils.fromCents(utils.toCents(value));
      }
    }
    if (Object.keys(cleaned).length > 0) result.categories = cleaned;
  }
  return result;
}

export function readBudget(store: Pick<Storage, 'getItem'>, code: string): LedgerBudget {
  try {
    return sanitizeBudget(JSON.parse(store.getItem(budgetStorageKey(code)) || 'null'));
  } catch {
    return {};
  }
}

export function saveBudget(store: Pick<Storage, 'setItem' | 'removeItem'>, code: string, budget: LedgerBudget): LedgerBudget {
  const cleaned = sanitizeBudget(budget);
  if (cleaned.monthly || (cleaned.categories && Object.keys(cleaned.categories).length > 0)) {
    store.setItem(budgetStorageKey(code), JSON.stringify(cleaned));
  } else {
    store.removeItem(budgetStorageKey(code));
  }
  return cleaned;
}

export type BudgetProgress = {
  limitCents: number;
  spentCents: number;
  remainingCents: number;
  ratio: number;
  status: 'ok' | 'warn' | 'over';
  daysLeft: number | null;
  dailyAllowanceCents: number | null;
};

export function evaluateBudget(
  limit: number,
  spentCents: number,
  period: string,
  today = utils.todayStr(),
): BudgetProgress {
  const limitCents = utils.toCents(limit);
  const remainingCents = limitCents - spentCents;
  const ratio = limitCents > 0 ? spentCents / limitCents : 0;
  const status: BudgetProgress['status'] = ratio > 1 ? 'over' : ratio >= 0.8 ? 'warn' : 'ok';
  let daysLeft: number | null = null;
  let dailyAllowanceCents: number | null = null;
  if (/^\d{4}-\d{2}$/.test(period) && today.startsWith(period + '-')) {
    const year = Number(period.slice(0, 4));
    const month = Number(period.slice(5, 7));
    const totalDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const currentDay = Number(today.slice(8, 10));
    daysLeft = Math.max(1, totalDays - currentDay + 1);
    dailyAllowanceCents = remainingCents > 0 ? Math.floor(remainingCents / daysLeft) : 0;
  }
  return { limitCents, spentCents, remainingCents, ratio, status, daysLeft, dailyAllowanceCents };
}
