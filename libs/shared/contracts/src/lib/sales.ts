import { z } from 'zod';
import {
  fromCents,
  fromThousandths,
  multiplyCents,
  toCents,
  toThousandths,
} from './money';
import { paginationQuerySchema } from './pagination';
import { moneySchema, type ProductUnit, quantitySchema } from './products';
import type { SaleReturn } from './returns';
import { compareBatchAge, type StockBatch } from './stock';

/*
 * Billing. A bill sells stock from batches, oldest first. When a product's
 * stock on hand is at more than one price, the cashier picks the price, and
 * the stock is taken from the batches at that price.
 *
 * Bill = items − item discounts − amount waived (round off). Profit is what the
 * bill brought in less what its stock cost, so discounts and waived amounts
 * come off the day's profit.
 */

/** Shops are in Sri Lanka: days and dates are counted there. */
export const SHOP_TIME_ZONE = 'Asia/Colombo';

/** The shop's date at a moment, `YYYY-MM-DD`. */
export function shopDate(moment: Date | string = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: SHOP_TIME_ZONE }).format(
    typeof moment === 'string' ? new Date(moment) : moment,
  );
}

/** Retail bills sell at "our price"; wholesale bills at the wholesale price. */
export const PRICE_TIERS = ['retail', 'wholesale'] as const;
export type PriceTier = (typeof PRICE_TIERS)[number];

export const PRICE_TIER_LABELS: Record<PriceTier, string> = {
  retail: 'Retail',
  wholesale: 'Wholesale',
};

export const PAYMENT_METHODS = [
  'cash',
  'card',
  'card_cash',
  'credit',
  'partial',
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  card: 'Card',
  card_cash: 'Card + cash',
  credit: 'Credit',
  partial: 'Partial payment',
};

/** Methods that leave money owed, so need a customer. */
export const CREDIT_METHODS: readonly PaymentMethod[] = ['credit', 'partial'];

/** Round off takes the bill down to a multiple of Rs 10: 152 → 150. */
export const ROUND_OFF_STEP = '10.00';
/** The most that can be waived off one bill. Larger reductions are item discounts. */
export const MAX_ROUND_OFF = '100.00';
export const MAX_SALE_LINES = 200;

/** Bill numbers count up per shop and print with leading zeros: 000123. */
export function formatBillNumber(number: number): string {
  return String(number).padStart(6, '0');
}

/* ── Prices of stock on hand ───────────────────────────────────────────────── */

export type SaleBatch = Pick<
  StockBatch,
  | 'id'
  | 'number'
  | 'receivedAt'
  | 'expiryDate'
  | 'quantityOnHand'
  | 'sellingPrice'
  | 'retailPrice'
  | 'wholesalePrice'
>;

/** The price a batch sells at on a bill of this tier. */
export function tierPrice(
  batch: Pick<SaleBatch, 'sellingPrice' | 'wholesalePrice'>,
  tier: PriceTier,
): string {
  return tier === 'wholesale' ? batch.wholesalePrice : batch.sellingPrice;
}

/** A price a product can be sold at on a bill, from one or more batches. */
export interface PriceOption {
  unitPrice: string;
  /** MRP of the oldest batch at this price, for "you saved" on the bill. */
  retailPrice: string;
  /** Stock on hand at this price. */
  quantityOnHand: string;
  /** Batches at this price, oldest first. */
  batchIds: string[];
}

/**
 * The prices a product's stock on hand sells at on a bill of this tier, oldest
 * stock first. Batches at the same price are one option.
 */
export function priceOptions(
  batches: readonly SaleBatch[],
  tier: PriceTier,
): PriceOption[] {
  const options = new Map<string, PriceOption>();
  for (const batch of [...batches]
    .filter((candidate) => toThousandths(candidate.quantityOnHand) > 0)
    .sort(compareBatchAge)) {
    const price = tierPrice(batch, tier);
    const option = options.get(price);
    if (option) {
      option.quantityOnHand = fromThousandths(
        toThousandths(option.quantityOnHand) +
          toThousandths(batch.quantityOnHand),
      );
      option.batchIds.push(batch.id);
    } else {
      options.set(price, {
        unitPrice: price,
        retailPrice: batch.retailPrice,
        quantityOnHand: fromThousandths(toThousandths(batch.quantityOnHand)),
        batchIds: [batch.id],
      });
    }
  }
  return [...options.values()];
}

/* ── Bill totals ───────────────────────────────────────────────────────────── */

export interface BillLineInput {
  quantity: string;
  unitPrice: string;
  /** Rupees off this line. */
  discount?: string;
}

export interface BillLineTotals {
  gross: string;
  discount: string;
  total: string;
}

export interface BillTotals {
  lines: BillLineTotals[];
  /** Items before discounts. */
  subtotal: string;
  discountTotal: string;
  /** After discounts, before the amount waived. */
  beforeRoundOff: string;
  roundOff: string;
  total: string;
}

/** Totals of a bill. The API and the till both use this, so they always agree. */
export function computeBill(
  lines: readonly BillLineInput[],
  roundOff = '0',
): BillTotals {
  let subtotal = 0;
  let discounts = 0;
  const lineTotals = lines.map((line) => {
    const gross = multiplyCents(line.quantity, line.unitPrice);
    const discount = toCents(line.discount ?? '0');
    subtotal += gross;
    discounts += discount;
    return {
      gross: fromCents(gross),
      discount: fromCents(discount),
      total: fromCents(gross - discount),
    };
  });
  const before = subtotal - discounts;
  const waived = toCents(roundOff);
  return {
    lines: lineTotals,
    subtotal: fromCents(subtotal),
    discountTotal: fromCents(discounts),
    beforeRoundOff: fromCents(before),
    roundOff: fromCents(waived),
    total: fromCents(before - waived),
  };
}

/** What rounding down to Rs 10 waives: 152.00 → "2.00", 1,238.50 → "8.50". */
export function suggestedRoundOff(beforeRoundOff: string): string {
  const cents = toCents(beforeRoundOff);
  return cents > 0 ? fromCents(cents % toCents(ROUND_OFF_STEP)) : '0.00';
}

/**
 * A discount typed at the till: rupees ("25") or a percentage of the line
 * ("10%"). Returns rupees, or null when it isn't a valid discount.
 */
export function parseDiscount(input: string, gross: string): string | null {
  const text = input.trim().replace(/,/g, '');
  if (text === '') return '0.00';
  const percent = /^(\d{1,3}(?:\.\d{1,2})?)\s*%$/.exec(text);
  if (percent) {
    const rate = Number(percent[1]);
    if (rate > 100) return null;
    return fromCents(Math.round((toCents(gross) * rate) / 100));
  }
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(text)) return null;
  return fromCents(toCents(text));
}

/* ── Payment ───────────────────────────────────────────────────────────────── */

export interface PaymentInput {
  method: PaymentMethod;
  /** Cash kept for the bill (not what the customer handed over). */
  cashAmount: string;
  cardAmount: string;
  /** What the customer handed over in cash. Defaults to the cash amount. */
  cashTendered?: string;
  customerId?: string;
}

export interface PaymentSplit {
  cash: string;
  card: string;
  /** Left owing, on the customer's account. */
  credit: string;
  tendered: string;
  change: string;
}

/** How a bill is paid, given the method and amounts. */
export function splitPayment(total: string, input: PaymentInput): PaymentSplit {
  const cash = toCents(input.cashAmount);
  const card = toCents(input.cardAmount);
  const tendered = input.cashTendered ? toCents(input.cashTendered) : cash;
  return {
    cash: fromCents(cash),
    card: fromCents(card),
    credit: fromCents(Math.max(toCents(total) - cash - card, 0)),
    tendered: fromCents(tendered),
    change: fromCents(Math.max(tendered - cash, 0)),
  };
}

export interface PaymentIssue {
  path: 'cashAmount' | 'cardAmount' | 'cashTendered' | 'customerId';
  message: string;
}

/** What is wrong with paying a bill this way, if anything. */
export function paymentIssues(
  total: string,
  input: PaymentInput,
): PaymentIssue[] {
  const issues: PaymentIssue[] = [];
  const due = toCents(total);
  const cash = toCents(input.cashAmount);
  const card = toCents(input.cardAmount);
  const paid = cash + card;
  const amount = (cents: number) => `Rs ${fromCents(cents)}`;

  switch (input.method) {
    case 'cash':
      if (card !== 0)
        issues.push({ path: 'cardAmount', message: 'Cash bills take no card' });
      if (cash !== due)
        issues.push({
          path: 'cashAmount',
          message: `Cash must be the bill total, ${amount(due)}`,
        });
      break;
    case 'card':
      if (cash !== 0)
        issues.push({ path: 'cashAmount', message: 'Card bills take no cash' });
      if (card !== due)
        issues.push({
          path: 'cardAmount',
          message: `Card must be the bill total, ${amount(due)}`,
        });
      break;
    case 'card_cash':
      if (card <= 0 || card >= due)
        issues.push({
          path: 'cardAmount',
          message: `Enter the card amount, less than ${amount(due)}`,
        });
      else if (paid !== due)
        issues.push({
          path: 'cashAmount',
          message: `Card and cash must add up to ${amount(due)}`,
        });
      break;
    case 'credit':
      if (paid !== 0)
        issues.push({
          path: 'cashAmount',
          message: 'A credit bill is paid later. Use partial payment instead',
        });
      break;
    case 'partial':
      if (paid <= 0)
        issues.push({
          path: 'cashAmount',
          message: 'Enter what the customer pays now',
        });
      else if (paid >= due)
        issues.push({
          path: 'cashAmount',
          message: `Paying now must be less than ${amount(due)}. Otherwise it’s not a partial payment`,
        });
      break;
  }
  if (CREDIT_METHODS.includes(input.method) && !input.customerId)
    issues.push({
      path: 'customerId',
      message: 'Choose the customer who will owe the rest',
    });
  if (input.cashTendered !== undefined && toCents(input.cashTendered) < cash)
    issues.push({
      path: 'cashTendered',
      message: `Cash received is less than ${amount(cash)}`,
    });
  return issues;
}

/* ── Requests ──────────────────────────────────────────────────────────────── */

const optionalMoney = (label: string) =>
  moneySchema(label).optional().default('0.00');

export const saleLineSchema = z
  .object({
    productId: z.uuid('Choose a product'),
    /** The price per unit: one of the prices the product's stock is at. */
    unitPrice: moneySchema('the price'),
    quantity: quantitySchema('the quantity').refine(
      (value) => toThousandths(value) > 0,
      'Enter a quantity above zero',
    ),
    /** Rupees off the whole line. */
    discount: optionalMoney('the discount'),
  })
  .superRefine((line, ctx) => {
    if (toCents(line.discount) > multiplyCents(line.quantity, line.unitPrice))
      ctx.addIssue({
        code: 'custom',
        path: ['discount'],
        message: 'Discount cannot be more than the item total',
      });
  });
export type SaleLineRequest = z.infer<typeof saleLineSchema>;

export const createSaleRequestSchema = z
  .object({
    /** Made by the till for each bill, so sending it twice makes one sale. */
    clientRef: z.uuid(),
    priceTier: z.enum(PRICE_TIERS).default('retail'),
    customerId: z.uuid().optional(),
    lines: z
      .array(saleLineSchema)
      .min(1, 'Add an item to the bill')
      .max(MAX_SALE_LINES, `A bill can have at most ${MAX_SALE_LINES} items`),
    /** Amount waived off the bill, such as 151 → 150. */
    roundOff: optionalMoney('the amount to waive'),
    paymentMethod: z.enum(PAYMENT_METHODS, {
      error: 'Choose how the customer pays',
    }),
    cashAmount: optionalMoney('the cash amount'),
    cardAmount: optionalMoney('the card amount'),
    cashTendered: moneySchema('the cash received').optional(),
    /** Card approval code or last 4 digits, from the card machine slip. */
    cardReference: z
      .string()
      .trim()
      .max(40, 'Card reference must be at most 40 characters')
      .optional(),
    /** The total the till showed. The sale is refused if it differs. */
    expectedTotal: moneySchema('the total'),
    note: z
      .string()
      .trim()
      .max(500, 'Note must be at most 500 characters')
      .optional(),
  })
  .superRefine((sale, ctx) => {
    const bill = computeBill(sale.lines, sale.roundOff);
    if (toCents(sale.roundOff) > toCents(MAX_ROUND_OFF))
      ctx.addIssue({
        code: 'custom',
        path: ['roundOff'],
        message: `At most Rs ${MAX_ROUND_OFF} can be waived. Give an item discount instead`,
      });
    else if (toCents(bill.total) < 0)
      ctx.addIssue({
        code: 'custom',
        path: ['roundOff'],
        message: 'The amount waived is more than the bill',
      });
    if (bill.total !== sale.expectedTotal)
      ctx.addIssue({
        code: 'custom',
        path: ['expectedTotal'],
        message: `The bill total is Rs ${bill.total}, not Rs ${sale.expectedTotal}`,
      });
    for (const issue of paymentIssues(bill.total, {
      method: sale.paymentMethod,
      cashAmount: sale.cashAmount,
      cardAmount: sale.cardAmount,
      cashTendered: sale.cashTendered,
      customerId: sale.customerId,
    }))
      ctx.addIssue({
        code: 'custom',
        path: [issue.path],
        message: issue.message,
      });
  });
export type CreateSaleRequest = z.infer<typeof createSaleRequestSchema>;
export type CreateSaleInput = z.input<typeof createSaleRequestSchema>;

export const saleCatalogQuerySchema = z.object({
  /** Name or barcode. */
  search: z.string().trim().min(1, 'Type a name or scan a barcode').max(100),
});
export type SaleCatalogQuery = z.infer<typeof saleCatalogQuerySchema>;

const dateSchema = z.iso.date({ error: 'Enter a date' });

export const listSalesQuerySchema = paginationQuerySchema.extend({
  /** Dates in the shop's time zone, inclusive. */
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  priceTier: z.enum(PRICE_TIERS).optional(),
  /** Only for people who may see every sale. */
  cashierId: z.uuid().optional(),
  customerId: z.uuid().optional(),
  /** Bill number. */
  number: z.coerce.number().int().min(1).optional(),
  /** Only voided bills, or only bills with something refunded. */
  status: z.enum(['voided', 'refunded']).optional(),
  shopId: z.uuid().optional(),
});
export type ListSalesQuery = z.infer<typeof listSalesQuerySchema>;

export const salesSummaryQuerySchema = z.object({
  /** Dates in the shop's time zone, inclusive. Default today. */
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  /** Only for people who may see every sale. */
  cashierId: z.uuid().optional(),
  customerId: z.uuid().optional(),
  shopId: z.uuid().optional(),
});
export type SalesSummaryQuery = z.infer<typeof salesSummaryQuerySchema>;

/* ── Responses ─────────────────────────────────────────────────────────────── */

/** A product as the till sees it: with the batches it can sell from. */
export interface SaleCatalogItem {
  id: string;
  name: string;
  /** Shown to the cashier under the name. Null when none is set. */
  sinhalaName: string | null;
  barcode: string | null;
  unit: ProductUnit;
  stockQuantity: string;
  /** Batches with stock on hand, oldest first. */
  batches: SaleBatch[];
}

export interface SaleSummary {
  id: string;
  /** Counts up per shop. Print with `formatBillNumber`. */
  number: number;
  shop: { id: string; name: string };
  cashier: { id: string; fullName: string } | null;
  customer: { id: string; name: string; phone: string | null } | null;
  priceTier: PriceTier;
  paymentMethod: PaymentMethod;
  itemCount: number;
  subtotal: string;
  discountTotal: string;
  roundOff: string;
  total: string;
  paidCash: string;
  paidCard: string;
  creditAmount: string;
  /** Null when the caller may not see costs. */
  costTotal: string | null;
  profit: string | null;
  /** Times the bill was printed again after the first print. */
  reprintCount: number;
  /** Set when the bill was voided. */
  voidedAt: string | null;
  /** Given back by voids and refunds. */
  refundedTotal: string;
  createdAt: string;
}

export interface SaleLine {
  id: string;
  lineNo: number;
  productId: string;
  productName: string;
  /** The product's Sinhala name when the bill was made, for bills in Sinhala. */
  productSinhalaName: string | null;
  unit: ProductUnit;
  quantity: string;
  unitPrice: string;
  /** MRP, for "you saved" on the bill. */
  retailPrice: string;
  gross: string;
  discount: string;
  total: string;
  costTotal: string | null;
  /** The batches the stock came from. */
  batches: { batchId: string; number: number; quantity: string }[];
  /** Given back by voids and refunds so far. */
  returnedQuantity: string;
}

export interface SaleDetail extends SaleSummary {
  lines: SaleLine[];
  cashTendered: string;
  changeDue: string;
  cardReference: string | null;
  note: string | null;
  /** What the customer owed after this bill, for credit and partial bills. */
  customerBalanceAfter: string | null;
  /** What the customer owes now. Null for walk-in bills. */
  customerBalance: string | null;
  /** Voids and refunds of the bill, oldest first. */
  returns: SaleReturn[];
}

/**
 * Sales over a range of days. Voided bills are left out. Refunds count on the
 * day they were made: they come off the cash, card, credit and profit figures.
 */
export interface SalesSummary {
  from: string;
  to: string;
  /** Bills not voided. */
  billCount: number;
  /** Takings: bill totals, after discounts and amounts waived. */
  salesTotal: string;
  discountTotal: string;
  roundOffTotal: string;
  /** Bills voided in the range. */
  voidCount: number;
  refundCount: number;
  /** Given back by refunds made in the range. */
  refundTotal: string;
  /** Cash taken less cash given back. */
  cashTotal: string;
  /** Card taken less card given back. */
  cardTotal: string;
  /** Left owing on customers' accounts, less what refunds took off. */
  creditTotal: string;
  /**
   * Cost of the stock sold, less stock refunded back to the shelves, plus
   * stock of voided bills that could not go back. Null when the caller may
   * not see costs.
   */
  costTotal: string | null;
  /** Takings less refunds less cost. */
  profit: string | null;
}
