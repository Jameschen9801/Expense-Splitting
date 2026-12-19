import { utils } from './utils';

export type CurrencyCode = 'JPY' | 'USD' | 'EUR' | 'KRW' | 'HKD' | 'GBP' | 'THB' | 'CNY';

export const currencies: { code: CurrencyCode; label: string; defaultRate: number }[] = [
  { code: 'JPY', label: '日圓 JPY', defaultRate: 0.215 },
  { code: 'USD', label: '美元 USD', defaultRate: 32.5 },
  { code: 'EUR', label: '歐元 EUR', defaultRate: 35.0 },
  { code: 'KRW', label: '韓元 KRW', defaultRate: 0.0235 },
  { code: 'HKD', label: '港幣 HKD', defaultRate: 4.18 },
  { code: 'THB', label: '泰銖 THB', defaultRate: 0.95 },
  { code: 'CNY', label: '人民幣 CNY', defaultRate: 4.5 },
  { code: 'GBP', label: '英鎊 GBP', defaultRate: 41.0 },
];

const RATES_KEY = 'warikan_fx_rates_v1';

export function readSavedRates(store: Pick<Storage, 'getItem'>): Partial<Record<CurrencyCode, number>> {
  try {
    const parsed = JSON.parse(store.getItem(RATES_KEY) || '{}');
    if (!parsed || typeof parsed !== 'object') return {};
    const valid: Partial<Record<CurrencyCode, number>> = {};
    for (const item of currencies) {
      const rate = Number(parsed[item.code]);
      if (Number.isFinite(rate) && rate > 0 && rate <= 10000) valid[item.code] = rate;
    }
    return valid;
  } catch {
    return {};
  }
}

export function saveRate(store: Pick<Storage, 'getItem' | 'setItem'>, code: CurrencyCode, rate: number) {
  if (!Number.isFinite(rate) || rate <= 0 || rate > 10000) return;
  try {
    const current = readSavedRates(store);
    current[code] = rate;
    store.setItem(RATES_KEY, JSON.stringify(current));
  } catch { /* ignore storage failure */ }
}

export function defaultRateFor(store: Pick<Storage, 'getItem'>, code: CurrencyCode): number {
  return readSavedRates(store)[code] ?? currencies.find(c => c.code === code)!.defaultRate;
}

export function convertToTwd(foreignAmount: number, rate: number): number | null {
  if (!Number.isFinite(foreignAmount) || foreignAmount <= 0 || !Number.isFinite(rate) || rate <= 0) return null;
  const twd = utils.fromCents(Math.round(foreignAmount * rate * 100));
  return twd > 0 && twd <= 1e9 ? twd : null;
}

export function formatForeignNote(code: CurrencyCode, foreignAmount: number, rate: number): string {
  return `原幣 ${code} ${utils.fmt(foreignAmount)}（匯率 ${rate}）`;
}

export function mergeForeignNote(existingNotes: string, fxNote: string): string {
  const cleaned = existingNotes.replace(/(?:^|\n)原幣 [A-Z]{3} [^\n]+/g, '').trim();
  return cleaned ? `${cleaned}\n${fxNote}` : fxNote;
}
