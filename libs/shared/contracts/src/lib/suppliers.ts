import { z } from 'zod';
import { phoneSchema } from './customers';
import { fromCents, multiplyCents } from './money';
import { paginationQuerySchema } from './pagination';
import { moneySchema, type ProductUnit } from './products';
import {
  batchCodeSchema,
  calendarDateSchema,
  checkBatch,
  positiveQuantity,
  stockNoteSchema,
} from './stock';

/*
 * Suppliers of a shop, and the goods they deliver. Each delivery is entered as
 * a goods received note (GRN): one document with every item on the supplier's
 * invoice. Each item becomes a stock batch with its own prices.
 *
 * A supplier's balance is what the shop owes them. Every change to it is an
 * entry in the supplier's account: a GRN adds its total.
 */

/* ── Suppliers ─────────────────────────────────────────────────────────────── */

export const supplierFields = {
  name: z
    .string()
    .trim()
    .min(1, 'Enter the supplier’s name')
    .max(120, 'Name must be at most 120 characters'),
  phone: phoneSchema.optional(),
  address: z
    .string()
    .trim()
    .max(300, 'Address must be at most 300 characters')
    .optional(),
  note: z
    .string()
    .trim()
    .max(500, 'Note must be at most 500 characters')
    .optional(),
};

export const createSupplierRequestSchema = z.object({
  ...supplierFields,
  /** What the shop already owed the supplier when they were added. */
  openingBalance: moneySchema('the amount owed').default('0.00'),
  /** Super admins only: the supplier's shop. */
  shopId: z.uuid().optional(),
});
export type CreateSupplierRequest = z.infer<typeof createSupplierRequestSchema>;

export const updateSupplierRequestSchema = z.object(supplierFields);
export type UpdateSupplierRequest = z.infer<typeof updateSupplierRequestSchema>;

export const listSuppliersQuerySchema = paginationQuerySchema.extend({
  /** Name or phone. */
  search: z.string().trim().max(100).optional(),
  /** Only suppliers the shop owes money. */
  owing: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  shopId: z.uuid().optional(),
});
export type ListSuppliersQuery = z.infer<typeof listSuppliersQuerySchema>;

/** What changed what the shop owes a supplier. */
export const SUPPLIER_ENTRY_TYPES = [
  /** Owed when the supplier was added. */
  'opening',
  /** A delivery: the GRN's total. */
  'goods_received',
] as const;
export type SupplierEntryType = (typeof SUPPLIER_ENTRY_TYPES)[number];

export const SUPPLIER_ENTRY_LABELS: Record<SupplierEntryType, string> = {
  opening: 'Owed when added',
  goods_received: 'Goods received',
};

export const listSupplierEntriesQuerySchema = paginationQuerySchema;
export type ListSupplierEntriesQuery = z.infer<
  typeof listSupplierEntriesQuerySchema
>;

export interface Supplier {
  id: string;
  shop: { id: string; name: string };
  name: string;
  phone: string | null;
  address: string | null;
  note: string | null;
  /** What the shop owes the supplier. */
  balance: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierEntry {
  id: string;
  type: SupplierEntryType;
  /** Signed: positive adds to what the shop owes. */
  amount: string;
  balanceAfter: string;
  /** The GRN, for goods received. */
  goodsReceipt: { id: string; number: number } | null;
  note: string | null;
  createdBy: { id: string; fullName: string } | null;
  createdAt: string;
}

/* ── Goods received notes ──────────────────────────────────────────────────── */

/** Most items one GRN takes. */
export const GOODS_RECEIPT_MAX_LINES = 200;

/** 12 → "GRN000012" */
export function formatGrnNumber(number: number): string {
  return `GRN${String(number).padStart(6, '0')}`;
}

export const supplierInvoiceNoSchema = z
  .string()
  .trim()
  .max(60, 'Invoice number must be at most 60 characters');

/** One item on the supplier's invoice. It becomes a batch of the product. */
export const goodsReceiptLineSchema = z
  .object({
    productId: z.uuid('Choose a product'),
    quantity: positiveQuantity('the quantity received'),
    buyingPrice: moneySchema('the buying price'),
    wholesalePrice: moneySchema('the wholesale price'),
    retailPrice: moneySchema('the retail price'),
    sellingPrice: moneySchema('our price'),
    /** The supplier's batch or lot number, as printed on the goods. */
    code: batchCodeSchema.optional(),
    expiryDate: calendarDateSchema('the expiry date').optional(),
    manufacturedDate: calendarDateSchema('the manufacture date').optional(),
  })
  .superRefine(checkBatch);
export type GoodsReceiptLineInput = z.input<typeof goodsReceiptLineSchema>;
export type GoodsReceiptLineRequest = z.infer<typeof goodsReceiptLineSchema>;

/**
 * A delivery from a supplier. Each line becomes a batch, its prices become the
 * product's current prices, and the total is added to what the shop owes the
 * supplier. Sending the same GRN again (same `clientRef`) saves it once.
 */
export const createGoodsReceiptRequestSchema = z.object({
  /** Made by the form for each GRN. */
  clientRef: z.uuid(),
  supplierId: z.uuid('Choose the supplier'),
  supplierInvoiceNo: supplierInvoiceNoSchema.optional(),
  /** The day the goods arrived. Not after today. */
  receivedOn: calendarDateSchema('the date received'),
  note: stockNoteSchema.optional(),
  lines: z
    .array(goodsReceiptLineSchema)
    .min(1, 'Add the items received')
    .max(
      GOODS_RECEIPT_MAX_LINES,
      `A GRN takes at most ${GOODS_RECEIPT_MAX_LINES} items. Enter the rest in another GRN.`,
    ),
});
export type CreateGoodsReceiptRequest = z.infer<
  typeof createGoodsReceiptRequestSchema
>;
export type CreateGoodsReceiptInput = z.input<
  typeof createGoodsReceiptRequestSchema
>;

/** A line's amount: quantity × buying price, to the cent. */
export function goodsReceiptLineTotal(line: {
  quantity: string;
  buyingPrice: string;
}): string {
  return fromCents(multiplyCents(line.quantity, line.buyingPrice));
}

/** What the GRN adds to what the shop owes: the sum of its lines' amounts. */
export function goodsReceiptTotal(
  lines: readonly { quantity: string; buyingPrice: string }[],
): string {
  return fromCents(
    lines.reduce(
      (sum, line) => sum + multiplyCents(line.quantity, line.buyingPrice),
      0,
    ),
  );
}

export const listGoodsReceiptsQuerySchema = paginationQuerySchema.extend({
  supplierId: z.uuid().optional(),
  /** GRN number ("GRN000012" or "12") or the supplier's invoice number. */
  search: z.string().trim().max(60).optional(),
  shopId: z.uuid().optional(),
});
export type ListGoodsReceiptsQuery = z.infer<
  typeof listGoodsReceiptsQuerySchema
>;

/** Reads "GRN000012", "grn12" or "12" as 12. Null for anything else. */
export function parseGrnNumber(text: string): number | null {
  const match = /^(?:grn)?\s*0*(\d{1,9})$/i.exec(text.trim());
  if (!match) return null;
  const number = Number(match[1]);
  return number > 0 ? number : null;
}

export interface GoodsReceiptSummary {
  id: string;
  shop: { id: string; name: string };
  /** Counts up per shop. Print with `formatGrnNumber`. */
  number: number;
  supplier: { id: string; name: string };
  supplierInvoiceNo: string | null;
  receivedOn: string;
  lineCount: number;
  total: string;
  note: string | null;
  createdBy: { id: string; fullName: string } | null;
  createdAt: string;
}

export interface GoodsReceiptLine {
  id: string;
  lineNo: number;
  product: { id: string; name: string; unit: ProductUnit };
  /** The batch the line became. Its details may have been corrected since. */
  batch: {
    id: string;
    number: number;
    code: string | null;
    expiryDate: string | null;
    manufacturedDate: string | null;
    wholesalePrice: string;
    retailPrice: string;
    sellingPrice: string;
  };
  quantity: string;
  /** As on the invoice. */
  buyingPrice: string;
  total: string;
}

export interface GoodsReceipt extends GoodsReceiptSummary {
  supplier: {
    id: string;
    name: string;
    phone: string | null;
    address: string | null;
  };
  lines: GoodsReceiptLine[];
}
