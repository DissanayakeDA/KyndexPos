import {
  parseUnit,
  PRODUCT_IMPORT_MAX_ROWS,
  type ProductSummary,
} from '@kyndex-pos/shared-contracts';

/**
 * The product spreadsheet: one layout for the export, the import template and
 * the import, so an exported file can be edited and imported back.
 */

/** Fields of an import row (see `productImportRowSchema`). */
export type SheetField =
  | 'name'
  | 'sinhalaName'
  | 'barcode'
  | 'unit'
  | 'categoryName'
  | 'supplierName'
  | 'buyingPrice'
  | 'wholesalePrice'
  | 'retailPrice'
  | 'sellingPrice'
  | 'stock'
  | 'reorderLevel'
  | 'id';

export type SheetColumnKind = 'text' | 'code' | 'money' | 'quantity';

export interface SheetColumn {
  field: SheetField;
  header: string;
  kind: SheetColumnKind;
  width: number;
  required: boolean;
  /** Shown as a note on the header cell. */
  note?: string;
  /** Other header spellings accepted on import, compared by `headerKey`. */
  aliases: readonly string[];
}

export const PRODUCT_SHEET_NAME = 'Products';

export const PRODUCT_SHEET_COLUMNS: readonly SheetColumn[] = [
  {
    field: 'name',
    header: 'Name',
    kind: 'text',
    width: 36,
    required: true,
    aliases: ['product', 'product name', 'item', 'item name'],
  },
  {
    field: 'sinhalaName',
    header: 'Sinhala name',
    kind: 'text',
    width: 30,
    required: false,
    note: 'Optional. The name in Sinhala letters, printed on bills in place of the name. Empty means none.',
    aliases: [
      'name in sinhala',
      'sinhala',
      'sinhala product name',
      'sinhala item name',
    ],
  },
  {
    field: 'barcode',
    header: 'Barcode',
    kind: 'code',
    width: 18,
    required: false,
    note: 'Optional. Unique in the shop. Keep this column formatted as Text so leading zeros are not lost.',
    aliases: ['barcode number', 'ean', 'upc'],
  },
  {
    field: 'unit',
    header: 'Unit',
    kind: 'text',
    width: 9,
    required: false,
    note: 'pcs, pack, box, kg, g, l, ml or m. Empty means pcs.',
    aliases: ['uom', 'unit of measure'],
  },
  {
    field: 'categoryName',
    header: 'Category',
    kind: 'text',
    width: 20,
    required: false,
    note: 'Optional. A category that does not exist yet is created.',
    aliases: ['category name'],
  },
  {
    field: 'supplierName',
    header: 'Supplier',
    kind: 'text',
    width: 22,
    required: false,
    aliases: ['supplier name', 'vendor'],
  },
  {
    field: 'buyingPrice',
    header: 'Buying price',
    kind: 'money',
    width: 14,
    required: true,
    aliases: ['cost', 'cost price', 'purchase price'],
  },
  {
    field: 'wholesalePrice',
    header: 'Wholesale price',
    kind: 'money',
    width: 16,
    required: true,
    aliases: ['wholesale'],
  },
  {
    field: 'retailPrice',
    header: 'Retail price (MRP)',
    kind: 'money',
    width: 18,
    required: true,
    aliases: ['mrp', 'retail', 'marked price'],
  },
  {
    field: 'sellingPrice',
    header: 'Our price',
    kind: 'money',
    width: 14,
    required: true,
    note: 'The price charged at the till. Not more than the retail price (MRP).',
    aliases: ['selling price', 'sale price', 'price'],
  },
  {
    field: 'stock',
    header: 'Stock',
    kind: 'quantity',
    width: 11,
    required: false,
    note: 'Starting stock for new products. Ignored for products that already exist: stock changes through stock entries.',
    aliases: ['starting stock', 'opening stock', 'quantity', 'qty'],
  },
  {
    field: 'reorderLevel',
    header: 'Reorder level',
    kind: 'quantity',
    width: 14,
    required: false,
    note: 'Optional. Stock alerts show the product as low when its stock falls to this or below. Empty means no low stock alert.',
    aliases: ['reorder point', 'minimum stock', 'min stock', 'low stock level'],
  },
  {
    field: 'id',
    header: 'Product ID (leave as is)',
    kind: 'code',
    width: 38,
    required: false,
    note: 'Filled in by the export. Leave it unchanged to update the product, or empty for a new product.',
    aliases: ['product id', 'id'],
  },
];

/** Compares header text loosely: "Retail price (MRP)" and "retail_price" both give "retailprice". */
export function headerKey(text: string): string {
  return text
    .replace(/\([^)]*\)/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

const COLUMN_BY_KEY = new Map<string, SheetColumn>();
for (const column of PRODUCT_SHEET_COLUMNS) {
  for (const name of [column.header, ...column.aliases])
    COLUMN_BY_KEY.set(headerKey(name), column);
}

/**
 * A cell as exceljs reads it: a primitive, a date, rich text, a formula with
 * its cached result, a hyperlink or an error.
 */
export type CellValue = unknown;

/** The text of a cell, as the person sees it. Empty cells give ''. */
export function cellText(value: CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number') return numberText(value);
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    const cell = value as Record<string, unknown>;
    if (Array.isArray(cell['richText']))
      return (cell['richText'] as { text?: unknown }[])
        .map((part) => (typeof part.text === 'string' ? part.text : ''))
        .join('')
        .trim();
    if ('result' in cell) return cellText(cell['result']);
    if ('formula' in cell || 'sharedFormula' in cell) return '';
    if ('text' in cell) return cellText(cell['text']);
    if ('error' in cell) return '';
  }
  return String(value).trim();
}

/**
 * Writes a number without floating point noise (0.1 + 0.2 shows as 0.3) and
 * without exponent notation. Money has 2 decimals and stock 3, so 6 is plenty.
 */
function numberText(value: number): string {
  if (!Number.isFinite(value)) return '';
  const fixed = value.toFixed(6);
  return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
}

/** A row ready for the import API: `row` plus the non-empty fields. */
export type SheetRow = { row: number } & Partial<Record<SheetField, string>>;

export interface ReadSheetResult {
  rows: SheetRow[];
  /** Problems with the sheet as a whole, such as missing columns. */
  problems: string[];
  /** The columns the sheet has, whether or not any row fills them. */
  fields: SheetField[];
}

/**
 * Reads a sheet given as rows of cells (`cells[0]` is row 1, the header).
 * Rows with every cell empty are skipped.
 */
export function readProductSheet(
  cells: readonly CellValue[][],
): ReadSheetResult {
  const [header = [], ...body] = cells;
  const problems: string[] = [];

  const columnAt = new Map<number, SheetColumn>();
  const seen = new Map<SheetField, string>();
  header.forEach((value, index) => {
    const text = cellText(value);
    if (!text) return;
    const column = COLUMN_BY_KEY.get(headerKey(text));
    if (!column) return; // Extra columns, such as Shop in a super admin's export, are ignored.
    const earlier = seen.get(column.field);
    if (earlier) {
      problems.push(
        `Columns "${earlier}" and "${text}" are both read as ${column.header}. Keep one of them.`,
      );
      return;
    }
    seen.set(column.field, text);
    columnAt.set(index, column);
  });

  const missing = PRODUCT_SHEET_COLUMNS.filter(
    (column) => column.required && !seen.has(column.field),
  ).map((column) => column.header);
  if (missing.length > 0) {
    problems.push(
      seen.size === 0
        ? 'The first row must hold the column names, as in the template.'
        : `The sheet has no ${listOf(missing)} column${missing.length > 1 ? 's' : ''}. Start from the template.`,
    );
  }
  const fields = [...seen.keys()];
  if (problems.length > 0) return { rows: [], problems, fields };

  const rows: SheetRow[] = [];
  body.forEach((cellsOfRow, index) => {
    const row: SheetRow = { row: index + 2 };
    let empty = true;
    for (const [at, column] of columnAt) {
      let text = cellText(cellsOfRow[at]);
      if (!text) continue;
      empty = false;
      if (column.kind === 'money' || column.kind === 'quantity')
        text = text.replace(/^(rs\.?|lkr)\s*/i, '');
      if (column.field === 'unit') text = parseUnit(text) ?? text;
      row[column.field] = text;
    }
    if (!empty) rows.push(row);
  });

  if (rows.length === 0)
    problems.push('The sheet has no products below the column names.');
  else if (rows.length > PRODUCT_IMPORT_MAX_ROWS)
    problems.push(
      `The sheet has ${rows.length.toLocaleString('en-GB')} products. Import at most ${PRODUCT_IMPORT_MAX_ROWS.toLocaleString('en-GB')} at a time: split it into smaller files.`,
    );
  return problems.length > 0
    ? { rows: [], problems, fields }
    : { rows, problems, fields };
}

function listOf(items: string[]): string {
  return items.length <= 1
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} or ${items.at(-1)}`;
}

/** A product as a sheet row, for the export. `null` cells stay empty. */
export function productToSheetValues(
  product: ProductSummary,
): Record<SheetField, string | number | null> {
  return {
    name: product.name,
    sinhalaName: product.sinhalaName,
    barcode: product.barcode,
    unit: product.unit,
    categoryName: product.category?.name ?? null,
    supplierName: product.supplierName,
    buyingPrice: toNumber(product.buyingPrice),
    wholesalePrice: toNumber(product.wholesalePrice),
    retailPrice: toNumber(product.retailPrice),
    sellingPrice: toNumber(product.sellingPrice),
    stock: toNumber(product.stockQuantity),
    reorderLevel: toNumber(product.reorderLevel),
    id: product.id,
  };
}

function toNumber(value: string | null): number | null {
  return value === null ? null : Number(value);
}

/** Sheet column for an API issue's field, to show "Our price" rather than "sellingPrice". */
export function columnHeader(field: string | undefined): string | undefined {
  if (!field) return undefined;
  return PRODUCT_SHEET_COLUMNS.find((column) => column.field === field)?.header;
}
