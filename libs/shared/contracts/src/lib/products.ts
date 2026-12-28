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

/** A product's name in Sinhala letters, for bills printed in Sinhala. */
export const sinhalaNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter the Sinhala name or leave it empty')
  .max(160, 'Sinhala name must be at most 160 characters');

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
  /**
   * Printed on bills instead of the name when the shop prints Sinhala names.
   * Left out, bills print the name.
   */
  sinhalaName: sinhalaNameSchema.optional(),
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
  /**
   * Stock alerts show the product as low when its stock falls to this or
   * below. Left out, only running out shows.
   */
  reorderLevel: quantitySchema('the reorder level').optional(),
};

type ProductFields = {
  unit: ProductUnit;
  categoryId?: string;
  categoryName?: string;
  retailPrice: string;
  sellingPrice: string;
  reorderLevel?: string;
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
  // Only a level read as a number ("6.000"): one that could not be read
  // already has its message.
  if (
    value.reorderLevel !== undefined &&
    /^\d+\.\d{3}$/.test(value.reorderLevel)
  ) {
    if (Number(value.reorderLevel) > 0)
      checkWholeQuantity(value.unit, value.reorderLevel, 'reorderLevel', ctx);
    else
      ctx.addIssue({
        code: 'custom',
        path: ['reorderLevel'],
        message: 'Enter a reorder level above 0, or leave it empty',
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
    /** Stock on hand when the product is added. Becomes the product's first batch. */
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
  .object({
    ...productFields,
    /**
     * Also give the stock on hand the changed prices. Without it, only stock
     * received from now on gets them: each batch keeps the prices it came with.
     */
    applyPricesToStock: z.boolean().default(false),
  })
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
  /** The name in Sinhala letters. Null when none is set. */
  sinhalaName: string | null;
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
  /** Low when the stock is at or below it. Null when none is set. */
  reorderLevel: string | null;
  /**
   * Lowest and highest "our price" of the stock on hand. They differ when
   * batches bought at different prices are in stock. Null when out of stock.
   */
  stockPriceRange: { min: string; max: string } | null;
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

/* ── Spreadsheet export and import ─────────────────────────────────────────── */

/** Most products one export returns. */
export const PRODUCT_EXPORT_MAX_ROWS = 10_000;
/** Most rows one import accepts. */
export const PRODUCT_IMPORT_MAX_ROWS = 2_000;

export const exportProductsQuerySchema = listProductsQuerySchema.omit({
  page: true,
  pageSize: true,
});
export type ExportProductsQuery = z.infer<typeof exportProductsQuerySchema>;

export interface ProductExport {
  items: ProductSummary[];
  /** True when more products matched than PRODUCT_EXPORT_MAX_ROWS. */
  truncated: boolean;
}

const UNIT_ALIASES: Record<string, ProductUnit> = {
  pc: 'pcs',
  pcs: 'pcs',
  piece: 'pcs',
  pieces: 'pcs',
  nos: 'pcs',
  unit: 'pcs',
  units: 'pcs',
  pack: 'pack',
  packs: 'pack',
  pkt: 'pack',
  packet: 'pack',
  packets: 'pack',
  box: 'box',
  boxes: 'box',
  kg: 'kg',
  kgs: 'kg',
  kilo: 'kg',
  kilos: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  g: 'g',
  gm: 'g',
  gms: 'g',
  gram: 'g',
  grams: 'g',
  l: 'l',
  ltr: 'l',
  litre: 'l',
  litres: 'l',
  liter: 'l',
  liters: 'l',
  ml: 'ml',
  millilitre: 'ml',
  millilitres: 'ml',
  milliliter: 'ml',
  milliliters: 'ml',
  m: 'm',
  metre: 'm',
  metres: 'm',
  meter: 'm',
  meters: 'm',
};

/**
 * Reads a unit as people type it in a spreadsheet: "pcs", "Kg", "Litres",
 * "Pieces (pcs)". Returns undefined when it is not recognised.
 */
export function parseUnit(text: string): ProductUnit | undefined {
  const key = text.trim().toLowerCase();
  if (UNIT_ALIASES[key]) return UNIT_ALIASES[key];
  // "Kilograms (kg)" and the other labels this app writes.
  const code = /\(([a-z]+)\)$/.exec(key)?.[1];
  return code ? UNIT_ALIASES[code] : undefined;
}

/**
 * One product row from a spreadsheet. `row` is the row number in the sheet,
 * used in error messages. A row with `id` updates that product; one without
 * updates the product with the same barcode, or is added as a new product.
 */
export const productImportRowSchema = z
  .object({
    row: z.number().int().min(1),
    id: z
      .uuid(
        'Product ID is not valid. Leave it as exported, or empty for a new product',
      )
      .optional(),
    name: productNameSchema,
    sinhalaName: sinhalaNameSchema.optional(),
    barcode: barcodeSchema.optional(),
    unit: z
      .enum(PRODUCT_UNITS, {
        error: `Unit must be one of: ${PRODUCT_UNITS.join(', ')}`,
      })
      .default('pcs'),
    categoryName: categoryNameSchema.optional(),
    supplierName: supplierNameSchema.optional(),
    buyingPrice: moneySchema('the buying price'),
    wholesalePrice: moneySchema('the wholesale price'),
    retailPrice: moneySchema('the retail price'),
    sellingPrice: moneySchema('our price'),
    /** Starting stock for new products. Ignored for existing ones. */
    stock: quantitySchema('the stock').optional(),
    reorderLevel: quantitySchema('the reorder level').optional(),
  })
  .superRefine((value, ctx) => {
    checkProduct(value, ctx);
    if (value.stock) checkWholeQuantity(value.unit, value.stock, 'stock', ctx);
  });
export type ProductImportRow = z.infer<typeof productImportRowSchema>;

export const importProductsRequestSchema = z.object({
  /** Super admins only: the shop to import into. */
  shopId: z.uuid().optional(),
  /** Check the rows and report what would change, without saving. */
  dryRun: z.boolean().default(false),
  /**
   * The sheet has a Reorder level column, so an empty cell clears a product's
   * reorder level. Without the column, products keep the ones they have.
   */
  reorderLevels: z.boolean().default(false),
  /**
   * The sheet has a Sinhala name column, so an empty cell clears a product's
   * Sinhala name. Without the column, products keep the ones they have.
   */
  sinhalaNames: z.boolean().default(false),
  /** Validated row by row, so every problem is reported with its row number. */
  rows: z
    .array(z.unknown())
    .min(1, 'The sheet has no products')
    .max(
      PRODUCT_IMPORT_MAX_ROWS,
      `Import at most ${PRODUCT_IMPORT_MAX_ROWS.toLocaleString('en-GB')} products at a time`,
    ),
});
export type ImportProductsRequest = z.infer<typeof importProductsRequestSchema>;

export interface ProductImportIssue {
  /** Row number in the sheet. */
  row: number;
  /** The row's field the problem is in, when there is one. */
  field?: string;
  message: string;
}

export interface ProductImportResult {
  dryRun: boolean;
  /** True only when the rows were written. Nothing is saved if any row has a problem. */
  saved: boolean;
  created: number;
  updated: number;
  unchanged: number;
  /** Categories the import creates (or created). */
  newCategories: string[];
  issues: ProductImportIssue[];
}
