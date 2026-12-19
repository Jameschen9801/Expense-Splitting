import { utils } from './utils';

export type ScheduleMode = 'once' | 'monthly' | 'installment';

export type ScheduledEntry = {
  date: string;
  amount: number;
  index: number;
  total: number;
};

export function addMonthsToDate(dateStr: string, monthsToAdd: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const targetMonthIndex = (m - 1) + monthsToAdd;
  const year = y + Math.floor(targetMonthIndex / 12);
  const month = ((targetMonthIndex % 12) + 12) % 12;
  const maxDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(d, maxDay);
  return `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function expandSchedule(
  baseDate: string,
  amount: number,
  mode: ScheduleMode,
  count: number,
): ScheduledEntry[] {
  const totalCents = utils.toCents(amount);
  if (totalCents <= 0) throw new Error('請填寫有效金額');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(baseDate)) throw new Error('請填寫有效日期');
  if (mode === 'once') {
    return [{ date: baseDate, amount: utils.fromCents(totalCents), index: 1, total: 1 }];
  }
  if (!Number.isInteger(count) || count < 2 || count > 36) {
    throw new Error('期數需為 2 到 36 期');
  }
  if (mode === 'monthly') {
    return Array.from({ length: count }, (_, i) => ({
      date: addMonthsToDate(baseDate, i),
      amount: utils.fromCents(totalCents),
      index: i + 1,
      total: count,
    }));
  }
  const baseCents = Math.floor(totalCents / count);
  if (baseCents <= 0) throw new Error('分期後每期金額須至少 0.01 元');
  let remainder = totalCents - baseCents * count;
  return Array.from({ length: count }, (_, i) => {
    const cents = baseCents + (remainder-- > 0 ? 1 : 0);
    return {
      date: addMonthsToDate(baseDate, i),
      amount: utils.fromCents(cents),
      index: i + 1,
      total: count,
    };
  });
}

export function scheduledDescription(baseDesc: string, entry: ScheduledEntry, mode: ScheduleMode): string {
  if (mode === 'once' || entry.total <= 1) return baseDesc.trim();
  const suffix = mode === 'installment' ? `（第 ${entry.index}/${entry.total} 期）` : `（${entry.index}/${entry.total}）`;
  const trimmed = baseDesc.trim();
  return trimmed ? `${trimmed} ${suffix}` : suffix;
}
