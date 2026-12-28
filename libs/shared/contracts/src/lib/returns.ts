import { z } from 'zod';
import { approvalSchema } from './approvals';
import { fromCents, toCents, toThousandths } from './money';
import { moneySchema, type ProductUnit, quantitySchema } from './products';
import { MAX_SALE_LINES } from './sales';

/*
 * Voids and refunds. Both give back items of a bill and are recorded as a
 * return with its own number:
 *
 * - A void cancels the whole bill on the day it was made, as if it was never
 *   sold. The bill drops out of that day's sales.
 * - A refund gives back some or all items, on any day. It counts on the day it
 *   is made, so past days' sales never change.
 *
 * Returned items go back to the batches they were sold from, unless damaged.
 * Money goes back the way the bill was paid: what the bill left owing comes
 * off the customer's account first, and the rest goes back as cash and card in
 * the proportions the bill was paid.
 */

export const SALE_RETURN_KINDS = ['void', 'refund'] as const;
export type SaleReturnKind = (typeof SALE_RETURN_KINDS)[number];

export const SALE_RETURN_KIND_LABELS: Record<SaleReturnKind, string> = {
  void: 'Void',
  refund: 'Refund',
};

/** Returns count up per shop, apart from bills: R000001. */
export function formatReturnNumber(number: number): string {
  return `R${String(number).padStart(6, '0')}`;
}

/** `whole × part ÷ of`, rounded half up. All three are whole numbers ≥ 0. */
function proportion(whole: number, part: number, of: number): number {
  if (of <= 0) return 0;
  const doubled = BigInt(whole) * BigInt(part) * 2n + BigInt(of);
  return Number(doubled / (2n * BigInt(of)));
}

/**
 * The share of an item's amount for the first `upTo` of its units, in cents.
 * Shares are taken from the start, so however an item comes back, in one go
 * or bit by bit, its pieces add up to the item's total exactly.
 */
function shareUpTo(totalCents: number, quantity: number, upTo: number): number {
  if (upTo >= quantity) return totalCents;
  if (upTo <= 0) return 0;
  return proportion(totalCents, upTo, quantity);
}

/** What giving back `quantity` of an item is worth, after `returnedBefore` came back already. */
export function returnLineAmount(
  line: { quantity: string; total: string },
  returnedBefore: string,
  quantity: string,
): string {
  const total = toCents(line.total);
  const sold = toThousandths(line.quantity);
  const before = toThousandths(returnedBefore);
  return fromCents(
    shareUpTo(total, sold, before + toThousandths(quantity)) -
      shareUpTo(total, sold, before),
  );
}

/** What a return needs to know about the bill. */
export interface ReturnableSale {
  total: string;
  paidCash: string;
  paidCard: string;
  creditAmount: string;
  /** Given back so far, by earlier returns. */
  refundedTotal: string;
  lines: {
    id: string;
    quantity: string;
    total: string;
    returnedQuantity: string;
  }[];
  returns: { cashBack: string; cardBack: string; creditBack: string }[];
  /** What the customer owes now. Null for walk-in bills. */
  customerBalance: string | null;
}

export interface ReturnPlan {
  items: { saleItemId: string; quantity: string; amount: string }[];
  /** The items' share of the bill. */
  itemsAmount: string;
  /**
   * Not given back: the bill's round off, kept when everything is back, or
   * whatever would take the bill's refunds above what it was paid.
   */
  keptBack: string;
  /** Given back: items less what is kept back. */
  amount: string;
  creditBack: string;
  cashBack: string;
  cardBack: string;
  /** Everything on the bill is back after this return. */
  everything: boolean;
}

/**
 * Works out a return of `items` from a bill: what each item is worth, the
 * amount given back and how it goes back. Quantities must already be checked
 * against what is left to return.
 */
export function planReturn(
  sale: ReturnableSale,
  items: readonly { saleItemId: string; quantity: string }[],
): ReturnPlan {
  const planned = items.map((item) => {
    const line = sale.lines.find(
      (candidate) => candidate.id === item.saleItemId,
    );
    return {
      saleItemId: item.saleItemId,
      quantity: item.quantity,
      amount: line
        ? returnLineAmount(line, line.returnedQuantity, item.quantity)
        : '0.00',
    };
  });
  const itemsCents = planned.reduce(
    (sum, item) => sum + toCents(item.amount),
    0,
  );
  const everything = sale.lines.every((line) => {
    const now = planned
      .filter((item) => item.saleItemId === line.id)
      .reduce((sum, item) => sum + toThousandths(item.quantity), 0);
    return (
      toThousandths(line.returnedQuantity) + now >= toThousandths(line.quantity)
    );
  });
  const left = Math.max(toCents(sale.total) - toCents(sale.refundedTotal), 0);
  const amount = everything ? left : Math.min(itemsCents, left);
  const split = splitReturn(fromCents(amount), sale);
  return {
    items: planned,
    itemsAmount: fromCents(itemsCents),
    keptBack: fromCents(Math.max(itemsCents - amount, 0)),
    amount: fromCents(amount),
    ...split,
    everything,
  };
}

/**
 * How an amount goes back: off the customer's account first, up to what the
 * bill left owing and they still owe; the rest as cash and card in the
 * proportions the bill was paid, or as cash when it was all on credit.
 */
export function splitReturn(
  amount: string,
  sale: Pick<
    ReturnableSale,
    'paidCash' | 'paidCard' | 'creditAmount' | 'returns' | 'customerBalance'
  >,
): { creditBack: string; cashBack: string; cardBack: string } {
  const cents = toCents(amount);
  const before = sale.returns.reduce(
    (sum, back) => ({
      card: sum.card + toCents(back.cardBack),
      credit: sum.credit + toCents(back.creditBack),
    }),
    { card: 0, credit: 0 },
  );
  const owedOnBill = Math.max(toCents(sale.creditAmount) - before.credit, 0);
  const owesNow =
    sale.customerBalance === null ? 0 : toCents(sale.customerBalance);
  const credit = Math.max(Math.min(cents, owedOnBill, owesNow), 0);
  const rest = cents - credit;
  const cash = toCents(sale.paidCash);
  const card = toCents(sale.paidCard);
  const cardBack = Math.min(
    proportion(rest, card, cash + card),
    Math.max(card - before.card, 0),
    rest,
  );
  return {
    creditBack: fromCents(credit),
    cashBack: fromCents(rest - cardBack),
    cardBack: fromCents(cardBack),
  };
}

/**
 * What a bill made once its returns are taken into account: takings less
 * refunds, less the cost of the stock that did not come back.
 */
export function profitAfterReturns(sale: {
  total: string;
  costTotal: string;
  refundedTotal: string;
  returns: { restockedCost: string | null }[];
}): string {
  const restocked = sale.returns.reduce(
    (sum, back) => sum + toCents(back.restockedCost ?? '0'),
    0,
  );
  return fromCents(
    toCents(sale.total) -
      toCents(sale.refundedTotal) -
      (toCents(sale.costTotal) - restocked),
  );
}

/* ── Requests ──────────────────────────────────────────────────────────────── */

export const saleReturnItemSchema = z.object({
  saleItemId: z.uuid('Choose an item of the bill'),
  quantity: quantitySchema('the quantity').refine(
    (value) => toThousandths(value) > 0,
    'Enter a quantity above zero',
  ),
  /** Back to the batch it was sold from. False for damaged goods. */
  restock: z.boolean().default(true),
});
export type SaleReturnItemRequest = z.infer<typeof saleReturnItemSchema>;

export const createSaleReturnRequestSchema = z
  .object({
    /** Made by the screen for each return, so sending it twice returns once. */
    clientRef: z.uuid(),
    kind: z.enum(SALE_RETURN_KINDS),
    reason: z
      .string()
      .trim()
      .min(3, 'Say why, in a few words')
      .max(300, 'Reason must be at most 300 characters'),
    items: z
      .array(saleReturnItemSchema)
      .min(1, 'Choose what is being returned')
      .max(MAX_SALE_LINES),
    /** The amount the screen showed. The return is refused if it differs. */
    expectedAmount: moneySchema('the amount'),
    /**
     * An admin's approval, for cashiers who may not void or refund on their
     * own. Ignored for those who may.
     */
    approval: approvalSchema.optional(),
  })
  .superRefine((request, ctx) => {
    const seen = new Set<string>();
    request.items.forEach((item, index) => {
      if (seen.has(item.saleItemId))
        ctx.addIssue({
          code: 'custom',
          path: ['items', index, 'saleItemId'],
          message: 'This item is listed twice',
        });
      seen.add(item.saleItemId);
    });
  });
export type CreateSaleReturnRequest = z.infer<
  typeof createSaleReturnRequestSchema
>;
export type CreateSaleReturnInput = z.input<
  typeof createSaleReturnRequestSchema
>;

/* ── Responses ─────────────────────────────────────────────────────────────── */

export interface SaleReturnItem {
  saleItemId: string;
  productName: string;
  /** As on the bill: the product's Sinhala name when the bill was made. */
  productSinhalaName: string | null;
  unit: ProductUnit;
  quantity: string;
  amount: string;
  /** Went back to stock. False when damaged. */
  restock: boolean;
}

export interface SaleReturn {
  id: string;
  /** Counts up per shop. Print with `formatReturnNumber`. */
  number: number;
  kind: SaleReturnKind;
  /** Given back in all. */
  amount: string;
  creditBack: string;
  cashBack: string;
  cardBack: string;
  /** What the customer owed after, when some came off their account. */
  customerBalanceAfter: string | null;
  /** Cost of the stock returned. Null when the caller may not see costs. */
  costTotal: string | null;
  /** Cost of the part that went back to stock. */
  restockedCost: string | null;
  reason: string;
  createdBy: { id: string; fullName: string } | null;
  /** The admin who approved it with their PIN, when a cashier made it. */
  approvedBy: { id: string; fullName: string } | null;
  createdAt: string;
  items: SaleReturnItem[];
}
