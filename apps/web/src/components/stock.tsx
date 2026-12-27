import Link from 'next/link';
import {
  formatBillNumber,
  STOCK_ADJUSTMENT_REASON_LABELS,
  STOCK_MOVEMENT_LABELS,
  type StockMovement,
} from '@kyndex-pos/shared-contracts';
import {
  daysBetween,
  expiryStatus,
  formatChange,
  formatDate,
  todayIso,
} from '../lib/stock';
import { formatDateTime, formatQuantity } from './ui';

/** A batch's expiry date with a warning when it has passed or is close. */
export function ExpiryDate({
  date,
  today = todayIso(),
}: {
  date: string | null;
  today?: string;
}) {
  const status = expiryStatus(date, today);
  if (!date || !status) return <span className="muted">—</span>;
  const days = daysBetween(today, date);
  return (
    <span className="expiry">
      {formatDate(date)}
      {status === 'expired' ? (
        <span className="badge badge--down">Expired</span>
      ) : status === 'soon' ? (
        <span className="badge badge--warn">
          {days === 0 ? 'Today' : `${days} day${days === 1 ? '' : 's'}`}
        </span>
      ) : null}
    </span>
  );
}

/** "Batch 2", with the supplier's lot number when there is one. */
export function BatchName({
  number,
  code,
}: {
  number: number;
  code: string | null;
}) {
  return (
    <>
      Batch {number}
      {code ? <span className="muted mono"> · {code}</span> : null}
    </>
  );
}

/** Stock history rows, newest first. */
export function MovementsTable({
  items,
  showProduct = true,
  showShop = false,
}: {
  items: StockMovement[];
  showProduct?: boolean;
  showShop?: boolean;
}) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>When</th>
            {showProduct ? <th>Product</th> : null}
            {showShop ? <th>Shop</th> : null}
            <th>Batch</th>
            <th>What</th>
            <th className="num">Change</th>
            <th className="num">Batch stock</th>
            <th>By</th>
          </tr>
        </thead>
        <tbody>
          {items.map((movement) => {
            const incoming = Number(movement.quantity) > 0;
            return (
              <tr key={movement.id}>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {formatDateTime(movement.createdAt)}
                </td>
                {showProduct ? (
                  <td>
                    <Link
                      href={`/products/${movement.product.id}`}
                      className="table__primary"
                    >
                      {movement.product.name}
                    </Link>
                  </td>
                ) : null}
                {showShop ? <td>{movement.shop.name}</td> : null}
                <td style={{ whiteSpace: 'nowrap' }}>
                  <BatchName
                    number={movement.batch.number}
                    code={movement.batch.code}
                  />
                </td>
                <td>
                  {movement.reason
                    ? STOCK_ADJUSTMENT_REASON_LABELS[movement.reason]
                    : STOCK_MOVEMENT_LABELS[movement.type]}
                  {movement.sale ? (
                    <>
                      {' on '}
                      <Link href={`/sales/${movement.sale.id}`}>
                        bill {formatBillNumber(movement.sale.number)}
                      </Link>
                    </>
                  ) : null}
                  {movement.note ? (
                    <div className="muted table__sub">{movement.note}</div>
                  ) : null}
                </td>
                <td
                  className={`num ${incoming ? 'change--in' : 'change--out'}`}
                >
                  {formatChange(movement.quantity)} {movement.product.unit}
                </td>
                <td className="num">{formatQuantity(movement.balanceAfter)}</td>
                <td>
                  {movement.createdBy?.fullName ?? (
                    <span className="muted">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
