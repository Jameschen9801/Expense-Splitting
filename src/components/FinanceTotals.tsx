import type { PeriodDelta } from '../lib/personalFinance';
import { utils } from '../lib/utils';

export const moneyFromCents = (value: number) => utils.fmt(utils.fromCents(value));

export function DeltaBadge({ delta, label, inverse = false }: { delta?: PeriodDelta; label: string; inverse?: boolean }) {
  if (!delta || (delta.previousCents === 0 && delta.diffCents === 0)) return null;
  if (delta.percent === null) return <span className="delta-badge">{label}無資料</span>;
  const sign = delta.percent > 0 ? '+' : '';
  const isBad = inverse ? delta.diffCents < 0 : delta.diffCents > 0;
  const isGood = inverse ? delta.diffCents > 0 : delta.diffCents < 0;
  const tone = isBad ? 'delta-up' : isGood ? 'delta-down' : '';
  return <span className={`delta-badge ${tone}`}>{label} {sign}{delta.percent}%</span>;
}

export function FinanceTotals({
  incomeCents, expenseCents, balanceCents, expenseDelta, incomeDelta, compareLabel,
}: {
  incomeCents: number; expenseCents: number; balanceCents: number;
  expenseDelta?: PeriodDelta; incomeDelta?: PeriodDelta; compareLabel?: string;
}) {
  const totals = [
    { label: '收入', value: incomeCents, className: 'finance-income', delta: incomeDelta, inverse: true },
    { label: '支出', value: expenseCents, className: '', delta: expenseDelta, inverse: false },
    { label: '結餘', value: balanceCents, className: balanceCents < 0 ? 'finance-negative' : '', delta: undefined, inverse: false },
  ];
  const stacked = totals.slice(0, 2).some(item => moneyFromCents(item.value).length > 9);
  return (
    <div className="finance-totals" data-stacked={stacked}>
      {totals.map(item => (
        <div key={item.label}>
          <div className="stat-label-row">
            <span className="stat-label">{item.label}</span>
            {compareLabel && item.delta && <DeltaBadge delta={item.delta} label={compareLabel} inverse={item.inverse} />}
          </div>
          <div className={`money ${item.className}`}>
            <span className="currency">NT$</span>{moneyFromCents(item.value)}
          </div>
        </div>
      ))}
    </div>
  );
}
