import type { ReactNode } from 'react';
import {
  CASH_DENOMINATIONS,
  type DenominationCounts,
  type DrawerFlows,
  fromCents,
  toCents,
} from '@kyndex-pos/shared-contracts';
import { formatMoney } from './ui';

/** "Over Rs 50.00", "Short Rs 200.00" or "Exact", for counted less expected. */
export function differenceText(difference: string): string {
  const cents = toCents(difference);
  if (cents === 0) return 'Exact';
  return `${cents > 0 ? 'Over' : 'Short'} ${formatMoney(fromCents(Math.abs(cents)))}`;
}

export function DifferenceBadge({ difference }: { difference: string }) {
  const cents = toCents(difference);
  return (
    <span
      className={`badge ${cents === 0 ? 'badge--ok' : cents > 0 ? 'badge--info' : 'badge--down'}`}
    >
      {differenceText(difference)}
    </span>
  );
}

/** An amount that can be below zero, as "−Rs 120.00". */
export function formatSigned(amount: string): string {
  const cents = toCents(amount);
  return `${cents < 0 ? '−' : ''}${formatMoney(fromCents(Math.abs(cents)))}`;
}

const ROWS: { key: keyof DrawerFlows; label: string; sign: '+' | '−' }[] = [
  { key: 'salesCash', label: 'Cash taken on bills', sign: '+' },
  { key: 'refundsCash', label: 'Given back by voids and refunds', sign: '−' },
  {
    key: 'customerPayments',
    label: 'Paid by customers on their accounts',
    sign: '+',
  },
  { key: 'supplierPayments', label: 'Paid to suppliers', sign: '−' },
  { key: 'cashIn', label: 'Cash in', sign: '+' },
  { key: 'cashOut', label: 'Cash out', sign: '−' },
];

/**
 * What should be in the drawer: the cash at the start, plus cash that came
 * in, less cash that went out.
 */
export function DrawerBreakdown({
  openingLabel,
  opening,
  flows,
  expected,
}: {
  openingLabel: ReactNode;
  opening: string;
  flows: DrawerFlows;
  expected: string;
}) {
  return (
    <dl className="drawer-sums">
      <div>
        <dt>{openingLabel}</dt>
        <dd>{formatMoney(opening)}</dd>
      </div>
      {ROWS.map(({ key, label, sign }) => (
        <div
          key={key}
          className={
            toCents(flows[key]) === 0 ? 'drawer-sums__none' : undefined
          }
        >
          <dt>{label}</dt>
          <dd>
            {sign} {formatMoney(flows[key])}
          </dd>
        </div>
      ))}
      <div className="drawer-sums__total">
        <dt>Should be in the drawer</dt>
        <dd>{formatSigned(expected)}</dd>
      </div>
    </dl>
  );
}

/** The notes and coins of a count, and what they add up to. */
export function CountsTable({
  counts,
  total,
}: {
  counts: DenominationCounts;
  total: string;
}) {
  const rows = CASH_DENOMINATIONS.map((value) => ({
    value,
    many: counts[`${value}`] ?? 0,
  })).filter(({ many }) => many > 0);
  if (rows.length === 0)
    return <div className="empty">The drawer was empty.</div>;
  return (
    <table className="table drawer-counter">
      <colgroup>
        <col className="drawer-counter__col-value" />
        <col className="drawer-counter__col-many" />
        <col />
      </colgroup>
      <thead>
        <tr>
          <th>Note or coin</th>
          <th className="num">How many</th>
          <th className="num">Amount</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ value, many }) => (
          <tr key={value}>
            <th scope="row">{formatMoney(fromCents(value * 100))}</th>
            <td className="num">{many}</td>
            <td className="num">
              {formatMoney(fromCents(value * 100 * many))}
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row" colSpan={2}>
            Counted
          </th>
          <td className="num">{formatMoney(total)}</td>
        </tr>
      </tfoot>
    </table>
  );
}
