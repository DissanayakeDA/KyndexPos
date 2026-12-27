import { z } from 'zod';
import { fromThousandths, toThousandths } from './money';
import { paginationQuerySchema } from './pagination';
import {
  moneySchema,
  type ProductUnit,
  quantitySchema,
  supplierNameSchema,
} from './products';

/*
 * Stock is kept in batches. Every delivery of a product is a batch with its own
 * prices, quantity and optional expiry date, so stock bought at Rs 300 and stock
 * bought a week later at Rs 350 are sold and counted separately.
 *
 * A product's `stockQuantity` is the sum of its batches' quantity on hand. Each
 * change to a batch is recorded as a stock movement.
 */

/** How stock changed. */
export const STOCK_MOVEMENT_TYPES = [
  /** Stock on hand when the product was added. */
  'opening',
  /** A delivery: creates a batch. */
  'received',
  /** A correction, or stock written off as damaged, expired or lost. */
  'adjustment',
  /** Sold on a bill. */
  'sale',
  /** Given back by a void or refund, to the batch it was sold from. */
  'return',
] as const;
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

export const STOCK_MOVEMENT_LABELS: Record<StockMovementType, string> = {
  opening: 'Starting stock',
  received: 'Received',
  adjustment: 'Adjustment',
  sale: 'Sold',
  return: 'Returned',
};

/** Why stock was adjusted. */
export const STOCK_ADJUSTMENT_REASONS = [
  'count_correction',
  'damaged',
  'expired',
  'lost',
  'returned_to_supplier',
  'other',
] as const;
export type StockAdjustmentReason = (typeof STOCK_ADJUSTMENT_REASONS)[number];

export const STOCK_ADJUSTMENT_REASON_LABELS: Record<
  StockAdjustmentReason,
  string
> = {
  count_correction: 'Stock count correction',
  damaged: 'Damaged',
  expired: 'Expired',
  lost: 'Lost or stolen',
  returned_to_supplier: 'Returned to supplier',
  other: 'Other',
};

export const STOCK_ADJUSTMENT_DIRECTIONS = ['increase', 'decrease'] as const;
export type StockAdjustmentDirection =
  (typeof STOCK_ADJUSTMENT_DIRECTIONS)[number];

/** Reasons that only ever take stock away. */
const REMOVE_ONLY_REASONS: readonly StockAdjustmentReason[] = [
  'damaged',
  'expired',
  'lost',
  'returned_to_supplier',
];

/** The reasons that fit adding or removing stock. */
export function adjustmentReasonsFor(
  direction: StockAdjustmentDirection,
): StockAdjustmentReason[] {
  return direction === 'decrease'
    ? [...STOCK_ADJUSTMENT_REASONS]
    : STOCK_ADJUSTMENT_REASONS.filter(
        (reason) => !REMOVE_ONLY_REASONS.includes(reason),
      );
}

/** A calendar date, `YYYY-MM-DD`. `label` completes "Enter … as a date". */
export const calendarDateSchema = (label: string) =>
  z.iso.date({ error: `Enter ${label} as a date` });

export const batchCodeSchema = z
  .string()
  .trim()
  .max(60, 'Batch number must be at most 60 characters');

export const stockNoteSchema = z
  .string()
  .trim()
  .max(500, 'Note must be at most 500 characters');

/** The details of a batch that can be corrected after it is received. */
const batchDetailFields = {
  /** The supplier's batch or lot number, as printed on the goods. */
  code: batchCodeSchema.optional(),
  supplierName: supplierNameSchema.optional(),
  expiryDate: calendarDateSchema('the expiry date').optional(),
  manufacturedDate: calendarDateSchema('the manufacture date').optional(),
  buyingPrice: moneySchema('the buying price'),
  wholesalePrice: moneySchema('the wholesale price'),
  retailPrice: moneySchema('the retail price'),
  sellingPrice: moneySchema('our price'),
};

export interface BatchPrices {
  retailPrice: string;
  sellingPrice: string;
  expiryDate?: string;
  manufacturedDate?: string;
}

/** Our price within the MRP, and the expiry date not before the manufacture date. */
export function checkBatch(value: BatchPrices, ctx: z.RefinementCtx): void {
  if (Number(value.sellingPrice) > Number(value.retailPrice)) {
    ctx.addIssue({
      code: 'custom',
      path: ['sellingPrice'],
      message: 'Our price cannot be more than the retail price (MRP)',
    });
  }
  if (
    value.expiryDate &&
    value.manufacturedDate &&
    value.manufacturedDate > value.expiryDate
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['expiryDate'],
      message: 'Expiry date cannot be before the manufacture date',
    });
  }
}

/** Positive quantity: at least 0.001. */
export const positiveQuantity = (label: string) =>
  quantitySchema(label).refine(
    (value) => Number(value) > 0,
    `Enter ${label} above zero`,
  );

/**
 * A delivery of a product. Creates a batch with these prices, and makes them the
 * product's current prices (the defaults for the next delivery).
 */
export const receiveStockRequestSchema = z
  .object({
    ...batchDetailFields,
    quantity: positiveQuantity('the quantity received'),
    note: stockNoteSchema.optional(),
  })
  .superRefine(checkBatch);
export type ReceiveStockRequest = z.infer<typeof receiveStockRequestSchema>;

/**
 * Corrects a batch's details. Its quantity changes only through adjustments.
 * The buying price may be left out to keep it, for people who may not see costs.
 */
export const updateStockBatchRequestSchema = z
  .object({
    ...batchDetailFields,
    buyingPrice: moneySchema('the buying price').optional(),
  })
  .superRefine(checkBatch);
export type UpdateStockBatchRequest = z.infer<
  typeof updateStockBatchRequestSchema
>;

export const adjustStockRequestSchema = z
  .object({
    batchId: z.uuid('Choose a batch'),
    direction: z.enum(STOCK_ADJUSTMENT_DIRECTIONS, {
      error: 'Choose whether to add or remove stock',
    }),
    quantity: positiveQuantity('the quantity'),
    reason: z.enum(STOCK_ADJUSTMENT_REASONS, { error: 'Choose a reason' }),
    note: stockNoteSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (!adjustmentReasonsFor(value.direction).includes(value.reason)) {
      ctx.addIssue({
        code: 'custom',
        path: ['reason'],
        message: `${STOCK_ADJUSTMENT_REASON_LABELS[value.reason]} can only remove stock`,
      });
    }
    if (value.reason === 'other' && !value.note) {
      ctx.addIssue({
        code: 'custom',
        path: ['note'],
        message: 'Say why the stock changed',
      });
    }
  });
export type AdjustStockRequest = z.infer<typeof adjustStockRequestSchema>;

export const listStockBatchesQuerySchema = z.object({
  /** Only batches with stock on hand. */
  inStock: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});
export type ListStockBatchesQuery = z.infer<typeof listStockBatchesQuerySchema>;

export const listStockMovementsQuerySchema = paginationQuerySchema.extend({
  productId: z.uuid().optional(),
  type: z.enum(STOCK_MOVEMENT_TYPES).optional(),
  /** Super admins only. Others always see their own shop. */
  shopId: z.uuid().optional(),
});
export type ListStockMovementsQuery = z.infer<
  typeof listStockMovementsQuerySchema
>;

export interface StockBatch {
  id: string;
  productId: string;
  /** 1 for a product's first batch, then 2, 3… */
  number: number;
  code: string | null;
  supplierName: string | null;
  receivedAt: string;
  expiryDate: string | null;
  manufacturedDate: string | null;
  /** Null when the caller may not see cost prices. */
  buyingPrice: string | null;
  wholesalePrice: string;
  retailPrice: string;
  sellingPrice: string;
  quantityReceived: string;
  quantityOnHand: string;
  createdAt: string;
  updatedAt: string;
}

export interface StockMovement {
  id: string;
  shop: { id: string; name: string };
  product: { id: string; name: string; unit: ProductUnit };
  batch: { id: string; number: number; code: string | null };
  type: StockMovementType;
  reason: StockAdjustmentReason | null;
  /** The bill, for stock sold or returned. */
  sale: { id: string; number: number } | null;
  /** Signed: positive added stock, negative removed it. */
  quantity: string;
  /** Batch stock after this movement. */
  balanceAfter: string;
  note: string | null;
  createdBy: { id: string; fullName: string } | null;
  createdAt: string;
}

/* ── Selling from batches ──────────────────────────────────────────────────── */

/** Oldest batch first: by received time, then batch number. */
export function compareBatchAge(
  a: Pick<StockBatch, 'receivedAt' | 'number'>,
  b: Pick<StockBatch, 'receivedAt' | 'number'>,
): number {
  if (a.receivedAt !== b.receivedAt)
    return a.receivedAt < b.receivedAt ? -1 : 1;
  return a.number - b.number;
}

type SellableBatch = Pick<
  StockBatch,
  | 'id'
  | 'number'
  | 'receivedAt'
  | 'quantityOnHand'
  | 'sellingPrice'
  | 'retailPrice'
  | 'wholesalePrice'
>;

/** A price the product can be sold at, from one or more batches. */
export interface SellingOption {
  sellingPrice: string;
  retailPrice: string;
  wholesalePrice: string;
  /** Stock on hand at this price. */
  quantityOnHand: string;
  /** Batches at this price, oldest first. */
  batchIds: string[];
}

/**
 * The prices a product's stock on hand can be sold at, oldest stock first.
 * Batches with the same prices are one option. When there is more than one
 * option, the cashier chooses the price at the till.
 */
export function sellingOptions(
  batches: readonly SellableBatch[],
): SellingOption[] {
  const options: SellingOption[] = [];
  const byPrice = new Map<string, SellingOption>();
  for (const batch of batches
    .filter((candidate) => Number(candidate.quantityOnHand) > 0)
    .sort(compareBatchAge)) {
    const key = `${batch.sellingPrice}|${batch.retailPrice}|${batch.wholesalePrice}`;
    const option = byPrice.get(key);
    if (option) {
      option.quantityOnHand = addQuantities(
        option.quantityOnHand,
        batch.quantityOnHand,
      );
      option.batchIds.push(batch.id);
    } else {
      const created: SellingOption = {
        sellingPrice: batch.sellingPrice,
        retailPrice: batch.retailPrice,
        wholesalePrice: batch.wholesalePrice,
        quantityOnHand: batch.quantityOnHand,
        batchIds: [batch.id],
      };
      byPrice.set(key, created);
      options.push(created);
    }
  }
  return options;
}

export interface BatchAllocation {
  batchId: string;
  quantity: string;
}

/**
 * Takes `quantity` from the given batches, oldest first. Returns the batches and
 * amounts to take, and how much could not be covered (`'0.000'` when all of it).
 */
export function allocateOldestFirst(
  batches: readonly SellableBatch[],
  quantity: string,
): { allocations: BatchAllocation[]; shortfall: string } {
  // Thousandths, so the arithmetic is exact.
  let remaining = toThousandths(quantity);
  const allocations: BatchAllocation[] = [];
  for (const batch of [...batches].sort(compareBatchAge)) {
    if (remaining <= 0) break;
    const available = toThousandths(batch.quantityOnHand);
    if (available <= 0) continue;
    const take = Math.min(available, remaining);
    allocations.push({ batchId: batch.id, quantity: fromThousandths(take) });
    remaining -= take;
  }
  return { allocations, shortfall: fromThousandths(Math.max(remaining, 0)) };
}

function addQuantities(a: string, b: string): string {
  return fromThousandths(toThousandths(a) + toThousandths(b));
}
