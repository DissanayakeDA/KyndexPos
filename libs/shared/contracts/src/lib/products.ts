import { z } from 'zod';
import { paginationQuerySchema } from './pagination';

/** Units a product is counted and sold in. */
export const PRODUCT_UNITS = [
  'pcs',
  'pack',
  'box',
  'kg',
  'g',
  'l',
  'ml',
  'm',
] as const;
export type ProductUnit = (typeof PRODUCT_UNITS)[number];

export const PRODUCT_UNIT_LABELS: Record<ProductUnit, string> = {
  pcs: 'Pieces (pcs)',
  pack: 'Packs',
  box: 'Boxes',
  kg: 'Kilograms (kg)',
  g: 'Grams (g)',
  l: 'Litres (l)',
  ml: 'Millilitres (ml)',
  m: 'Metres (m)',
};

/** Units measured by weight, volume or length, which allow fractional quantities. */
export const FRACTIONAL_UNITS: readonly ProductUnit[] = [
  'kg',
  'g',
  'l',
  'ml',
  'm',
];

export function allowsFractions(unit: ProductUnit): boolean {
  return FRACTIONAL_UNITS.includes(unit);
}

/** How stock changed. Starting stock is recorded as an `opening` movement. */
export const STOCK_MOVEMENT_TYPES = ['opening'] as const;
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];

/**
 * Normalises a non-negative decimal (`"1,250.5"`, `1250.5`) to a fixed number of
 * decimals (`"1250.50"`). Amounts travel as strings so they are never rounded by
 * floating point on the way to Postgres `numeric` columns.
 */
function decimalSchema(options: {
  label: string;
  integerDigits: number;
  decimals: number;
}) {
  const { label, integerDigits, decimals } = options;
  const pattern = new RegExp(
    `^\\d{1,${integerDigits}}(\\.\\d{1,${decimals}})?$`,
  );
  return z
    .union([z.string(), z.number()], { error: `Enter ${label}` })
    .transform((value) => String(value).trim().replace(/,/g, ''))
    .refine((value) => value !== '', `Enter ${label}`)
    .refine(
      (value) => pattern.test(value),
      decimals === 2
        ? `Enter ${label} as an amount, for example 1250 or 1250.50`
        : `Enter ${label} as a number with up to ${decimals} decimals`,
    )
    .transform((value) => {
      const [whole = '0', fraction = ''] = value.split('.');
      const digits = whole.replace(/^0+(?=\d)/, '');
      return `${digits}.${fraction.padEnd(decimals, '0')}`;
    });
}

/**
 * Money, up to 12 digits and 2 decimals (Postgres `numeric(14, 2)`).
 * `label` completes "Enter …", for example "the buying price" or "our price".
 */
export const moneySchema = (label: string) =>
  decimalSchema({ label, integerDigits: 12, decimals: 2 });

/** Stock quantity, up to 11 digits and 3 decimals (Postgres `numeric(14, 3)`). */
export const quantitySchema = (label: string) =>
  decimalSchema({ label, integerDigits: 11, decimals: 3 });

export const productNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter the product name')
  .max(160, 'Product name must be at most 160 characters');

export const barcodeSchema = z
  .string()
  .trim()
  .min(1, 'Enter a barcode or leave it empty')
  .max(64, 'Barcode must be at most 64 characters')
  .regex(
    /^[\x21-\x7E]+$/,
    'Barcode can contain letters, numbers and symbols, but no spaces',
  );

export const categoryNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter the category name')
  .max(60, 'Category name must be at most 60 characters');

export const supplierNameSchema = z
  .string()
  .trim()
  .max(120, 'Supplier name must be at most 120 characters');

/** Fields shared by creating and editing a product. */
const productFields = {
  name: productNameSchema,
  barcode: barcodeSchema.optional(),
  unit: z.enum(PRODUCT_UNITS, { error: 'Choose a unit' }).default('pcs'),
  /** An existing category of the product's shop. */
  categoryId: z.uuid().optional(),
  /** A category by name: reuses the shop's category with this name, or creates it. */
  categoryName: categoryNameSchema.optional(),
  supplierName: supplierNameSchema.optional(),
  /** Cost price paid to the supplier. */
  buyingPrice: moneySchema('the buying price'),
  /** Price for wholesale customers. */
  wholesalePrice: moneySchema('the wholesale price'),
  /** Marked retail price (MRP) printed on the item. */
  retailPrice: moneySchema('the retail price'),
  /** "Our price": what the shop charges retail customers. Never above the MRP. */
  sellingPrice: moneySchema('our price'),
};

type ProductFields = {
  categoryId?: string;
  categoryName?: string;
  retailPrice: string;
  sellingPrice: string;
};

function checkProduct(value: ProductFields, ctx: z.RefinementCtx): void {
  if (value.categoryId && value.categoryName) {
    ctx.addIssue({
      code: 'custom',
      path: ['categoryName'],
      message: 'Choose a category or enter a new one, not both',
    });
  }
  if (Number(value.sellingPrice) > Number(value.retailPrice)) {
    ctx.addIssue({
      code: 'custom',
      path: ['sellingPrice'],
      message: 'Our price cannot be more than the retail price (MRP)',
    });
  }
}

function checkWholeQuantity(
  unit: ProductUnit,
  quantity: string,
  path: string,
  ctx: z.RefinementCtx,
): void {
  if (!allowsFractions(unit) && !/\.0+$/.test(quantity)) {
    ctx.addIssue({
      code: 'custom',
      path: [path],
      message: `${PRODUCT_UNIT_LABELS[unit]} are counted in whole numbers`,
    });
  }
}

export const createProductRequestSchema = z
  .object({
    ...productFields,
    /** Super admins only: the shop the product belongs to. */
    shopId: z.uuid().optional(),
    /** Stock on hand when the product is added. Recorded as an opening stock movement. */
    startingStock: quantitySchema('the starting stock').default('0.000'),
  })
  .superRefine((value, ctx) => {
    checkProduct(value, ctx);
    checkWholeQuantity(value.unit, value.startingStock, 'startingStock', ctx);
  });
export type CreateProductRequest = z.infer<typeof createProductRequestSchema>;
export type CreateProductInput = z.input<typeof createProductRequestSchema>;

/**
 * Replaces a product's details. Optional fields that are left out are cleared.
 * Stock is not edited here: it changes only through stock movements.
 */
export const updateProductRequestSchema = z
  .object(productFields)
  .superRefine(checkProduct);
export type UpdateProductRequest = z.infer<typeof updateProductRequestSchema>;

export const listProductsQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  categoryId: z.uuid().optional(),
  /** Super admins only. Others always see their own shop. */
  shopId: z.uuid().optional(),
});
export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;

export interface ProductSummary {
  id: string;
  shop: { id: string; name: string };
  name: string;
  barcode: string | null;
  unit: ProductUnit;
  category: { id: string; name: string } | null;
  supplierName: string | null;
  /** Null when the caller may not manage products: cost prices are hidden from them. */
  buyingPrice: string | null;
  wholesalePrice: string;
  retailPrice: string;
  sellingPrice: string;
  stockQuantity: string;
  createdAt: string;
  updatedAt: string;
}

export const createCategoryRequestSchema = z.object({
  name: categoryNameSchema,
  /** Super admins only: the shop the category belongs to. */
  shopId: z.uuid().optional(),
});
export type CreateCategoryRequest = z.infer<typeof createCategoryRequestSchema>;

export const updateCategoryRequestSchema = z.object({
  name: categoryNameSchema,
});
export type UpdateCategoryRequest = z.infer<typeof updateCategoryRequestSchema>;

export const listCategoriesQuerySchema = z.object({
  /** Super admins only. Others always see their own shop. */
  shopId: z.uuid().optional(),
});
export type ListCategoriesQuery = z.infer<typeof listCategoriesQuerySchema>;

export interface ProductCategory {
  id: string;
  shop: { id: string; name: string };
  name: string;
  productCount: number;
  createdAt: string;
}
