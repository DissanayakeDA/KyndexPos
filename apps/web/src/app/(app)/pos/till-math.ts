import {
  allowsFractions,
  computeBill,
  fromCents,
  type PaymentInput,
  type PaymentMethod,
  parseDiscount,
  type PriceTier,
  priceOptions,
  type SaleCatalogItem,
  tierPrice,
  toCents,
  toThousandths,
} from '@kyndex-pos/shared-contracts';

/** An item on the bill being rung up. Inputs are kept as typed. */
export interface TillLine {
  key: string;
  product: SaleCatalogItem;
  unitPrice: string;
  quantity: string;
  /** Rupees ("25") or a percentage ("10%"). */
  discountText: string;
}

/** An amount typed at the till: "1,250.5" → "1250.50". Empty → null; invalid → undefined. */
export function parseMoneyInput(text: string): string | null | undefined {
  const value = text.trim().replace(/,/g, '');
  if (value === '') return null;
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(value)) return undefined;
  return fromCents(toCents(value));
}

/** A quantity typed at the till, or an error message. */
export function checkQuantity(
  text: string,
  unit: SaleCatalogItem['unit'],
): { quantity: string } | { error: string } {
  const value = text.trim();
  if (!/^\d{1,11}(\.\d{1,3})?$/.test(value) || toThousandths(value) <= 0)
    return { error: 'Enter a quantity' };
  if (!allowsFractions(unit) && toThousandths(value) % 1000 !== 0)
    return { error: 'Whole numbers only' };
  return { quantity: value };
}

/** Each line's totals, discount and problems, and the bill's totals. */
export function billFor(lines: readonly TillLine[], roundOffText: string) {
  const rows = lines.map((line) => {
    const checked = checkQuantity(line.quantity, line.product.unit);
    const quantity = 'quantity' in checked ? checked.quantity : '0';
    const gross = computeBill([
      { quantity, unitPrice: line.unitPrice },
    ]).subtotal;
    const discount = parseDiscount(line.discountText, gross);
    const errors: { quantity?: string; discount?: string } = {};
    if ('error' in checked) errors.quantity = checked.error;
    if (discount === null) errors.discount = 'Enter rupees or a %';
    else if (toCents(discount) > toCents(gross))
      errors.discount = 'More than the item';
    return {
      line,
      quantity,
      gross,
      discount: discount !== null && !errors.discount ? discount : '0.00',
      errors,
    };
  });
  const roundOff = parseMoneyInput(roundOffText);
  const totals = computeBill(
    rows.map((row) => ({
      quantity: row.quantity,
      unitPrice: row.line.unitPrice,
      discount: row.discount,
    })),
    roundOff ?? '0',
  );
  return { rows, totals, roundOffValid: roundOff !== undefined };
}

/**
 * Stock left at a line's price after the other lines of the same product and
 * price, in thousandths.
 */
export function stockLeftFor(
  line: TillLine,
  lines: readonly TillLine[],
  tier: PriceTier,
): number {
  const option = priceOptions(line.product.batches, tier).find(
    (candidate) => candidate.unitPrice === line.unitPrice,
  );
  const onHand = option ? toThousandths(option.quantityOnHand) : 0;
  const others = lines
    .filter(
      (other) =>
        other.key !== line.key &&
        other.product.id === line.product.id &&
        other.unitPrice === line.unitPrice,
    )
    .reduce((sum, other) => {
      const checked = checkQuantity(other.quantity, other.product.unit);
      return (
        sum + ('quantity' in checked ? toThousandths(checked.quantity) : 0)
      );
    }, 0);
  return onHand - others;
}

/**
 * The retail price (MRP) of the stock a line sells from: that of the oldest
 * batch at the line's price. Null when no stock on hand sells at that price.
 */
export function retailPriceFor(line: TillLine, tier: PriceTier): string | null {
  return (
    priceOptions(line.product.batches, tier).find(
      (option) => option.unitPrice === line.unitPrice,
    )?.retailPrice ?? null
  );
}

/**
 * The line's price on a bill of the other tier: the price of the same stock,
 * taken from the oldest batch the line's current price comes from.
 */
export function repriceLine(
  line: TillLine,
  from: PriceTier,
  to: PriceTier,
): TillLine {
  const batch =
    line.product.batches.find(
      (candidate) => tierPrice(candidate, from) === line.unitPrice,
    ) ?? line.product.batches[0];
  return batch ? { ...line, unitPrice: tierPrice(batch, to) } : line;
}

export interface PaymentFields {
  method: PaymentMethod;
  /** What the customer handed over (cash, card + cash). */
  cashReceived: string;
  /** Card part (card + cash, partial). */
  cardAmount: string;
  /** Cash paid now (partial). */
  cashNow: string;
}

/** The payment the fields describe, or which field cannot be read. */
export function paymentFor(
  total: string,
  fields: PaymentFields,
  customerId: string | undefined,
): { payment: PaymentInput } | { invalid: keyof PaymentFields } {
  const read = (key: 'cashReceived' | 'cardAmount' | 'cashNow') => {
    const value = parseMoneyInput(fields[key]);
    return value === undefined ? undefined : (value ?? '0.00');
  };
  const cashReceived = read('cashReceived');
  const cardAmount = read('cardAmount');
  const cashNow = read('cashNow');
  if (cashReceived === undefined) return { invalid: 'cashReceived' };
  if (cardAmount === undefined) return { invalid: 'cardAmount' };
  if (cashNow === undefined) return { invalid: 'cashNow' };
  const received = fields.cashReceived.trim() ? cashReceived : undefined;

  switch (fields.method) {
    case 'cash':
      return {
        payment: {
          method: 'cash',
          cashAmount: total,
          cardAmount: '0.00',
          cashTendered: received ?? total,
          customerId,
        },
      };
    case 'card':
      return {
        payment: {
          method: 'card',
          cashAmount: '0.00',
          cardAmount: total,
          customerId,
        },
      };
    case 'card_cash': {
      const cash = fromCents(Math.max(toCents(total) - toCents(cardAmount), 0));
      return {
        payment: {
          method: 'card_cash',
          cashAmount: cash,
          cardAmount,
          cashTendered: received ?? cash,
          customerId,
        },
      };
    }
    case 'credit':
      return {
        payment: {
          method: 'credit',
          cashAmount: '0.00',
          cardAmount: '0.00',
          customerId,
        },
      };
    case 'partial':
      return {
        payment: {
          method: 'partial',
          cashAmount: cashNow,
          cardAmount,
          cashTendered: cashNow,
          customerId,
        },
      };
  }
}

/** What a cash bill becomes when it is completed without enough cash. */
export type CashShortfallMove =
  { method: 'credit' } | { method: 'partial'; cashNow: string };

/**
 * A cash bill completed with no cash received becomes a credit bill, and one
 * with less than the total becomes a partial payment of what was received.
 * Null when the cash covers the bill, or cannot be read (the field says so).
 */
export function cashShortfallMove(
  total: string,
  fields: PaymentFields,
): CashShortfallMove | null {
  if (fields.method !== 'cash' || toCents(total) <= 0) return null;
  const received = parseMoneyInput(fields.cashReceived);
  if (received === undefined) return null;
  if (received === null || toCents(received) === 0) return { method: 'credit' };
  if (toCents(received) < toCents(total))
    return { method: 'partial', cashNow: received };
  return null;
}

/** Notes a customer is likely to hand over: the exact amount, then round amounts above it. */
export function quickCashAmounts(due: string): string[] {
  const cents = toCents(due);
  if (cents <= 0) return [];
  const amounts = new Set<number>([cents]);
  for (const step of [100, 500, 1000, 5000]) {
    const stepCents = step * 100;
    amounts.add(Math.ceil(cents / stepCents) * stepCents);
  }
  return [...amounts]
    .sort((a, b) => a - b)
    .slice(0, 4)
    .map(fromCents);
}
