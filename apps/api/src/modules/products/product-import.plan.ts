import {
  allowsFractions,
  PRODUCT_UNIT_LABELS,
  type ProductImportIssue,
  type ProductImportRow,
  productImportRowSchema,
  type ProductUnit,
} from '@kyndex-pos/shared-contracts';

/** A product of the shop that an import row may update. */
export interface ExistingProduct {
  id: string;
  name: string;
  sinhalaName: string | null;
  barcode: string | null;
  unit: ProductUnit;
  categoryId: string | null;
  supplierName: string | null;
  buyingPrice: string;
  wholesalePrice: string;
  retailPrice: string;
  sellingPrice: string;
  stockQuantity: string;
  reorderLevel: string | null;
}

export interface ExistingCategory {
  id: string;
  name: string;
}

/** A product's details as a row sets them. The category is named, not yet an id. */
export interface ImportDetails {
  name: string;
  sinhalaName: string | null;
  barcode: string | null;
  unit: ProductUnit;
  categoryName: string | null;
  supplierName: string | null;
  buyingPrice: string;
  wholesalePrice: string;
  retailPrice: string;
  sellingPrice: string;
  reorderLevel: string | null;
}

export type Changes = Record<string, { from: unknown; to: unknown }>;

export interface ImportPlan {
  issues: ProductImportIssue[];
  creates: { row: number; details: ImportDetails; stock: string }[];
  updates: {
    row: number;
    product: ExistingProduct;
    details: ImportDetails;
    changes: Changes;
  }[];
  unchanged: number;
  /** Categories to create, in the spelling first seen. */
  newCategories: string[];
}

/** Validates each raw row on its own, so every problem is reported with its row number. */
export function parseImportRows(raw: readonly unknown[]): {
  rows: ProductImportRow[];
  issues: ProductImportIssue[];
} {
  const rows: ProductImportRow[] = [];
  const issues: ProductImportIssue[] = [];
  raw.forEach((value, index) => {
    const parsed = productImportRowSchema.safeParse(value);
    if (parsed.success) {
      rows.push(parsed.data);
      return;
    }
    const rowNumber =
      typeof (value as { row?: unknown })?.row === 'number'
        ? (value as { row: number }).row
        : index + 2;
    for (const issue of parsed.error.issues) {
      const field = issue.path.join('.');
      issues.push({
        row: rowNumber,
        ...(field ? { field } : {}),
        message: issue.message,
      });
    }
  });
  return { rows, issues };
}

function isWholeNumber(quantity: string): boolean {
  return !quantity.includes('.') || /\.0*$/.test(quantity);
}

const key = (name: string) => name.trim().toLowerCase();

/**
 * Works out what an import does: which rows add products, which update one
 * (matched by product ID, else barcode, else an unambiguous name when the row
 * has neither), which change nothing, and every problem.
 * Pure, so it is tested without a database.
 *
 * `reorderLevels` and `sinhalaNames` say the sheet has a Reorder level or a
 * Sinhala name column. Without one, the products it updates keep theirs.
 */
export function planImport(
  rows: readonly ProductImportRow[],
  existing: readonly ExistingProduct[],
  categories: readonly ExistingCategory[],
  {
    reorderLevels = false,
    sinhalaNames = false,
  }: { reorderLevels?: boolean; sinhalaNames?: boolean } = {},
): ImportPlan {
  const issues: ProductImportIssue[] = [];
  const byId = new Map(existing.map((product) => [product.id, product]));
  const byBarcode = new Map(
    existing
      .filter((product) => product.barcode)
      .map((product) => [product.barcode as string, product]),
  );
  const byName = new Map<string, ExistingProduct[]>();
  for (const product of existing) {
    const list = byName.get(key(product.name)) ?? [];
    list.push(product);
    byName.set(key(product.name), list);
  }
  const categoryNameById = new Map(categories.map((c) => [c.id, c.name]));
  const knownCategories = new Set(categories.map((c) => key(c.name)));

  const barcodeRows = new Map<string, number>();
  const idRows = new Map<string, number>();
  const nameRows = new Map<string, number>();
  const matchedRows = new Map<string, number>();
  const newCategories = new Map<string, string>();
  const plan: ImportPlan = {
    issues,
    creates: [],
    updates: [],
    unchanged: 0,
    newCategories: [],
  };

  for (const row of rows) {
    const problems: ProductImportIssue[] = [];
    const add = (field: string, message: string) =>
      problems.push({ row: row.row, field, message });

    if (row.barcode) {
      const first = barcodeRows.get(row.barcode);
      if (first) add('barcode', `Same barcode as row ${first}`);
      else barcodeRows.set(row.barcode, row.row);
    }
    if (row.id) {
      const first = idRows.get(row.id);
      if (first) add('id', `Same product ID as row ${first}`);
      else idRows.set(row.id, row.row);
    }

    if (!row.id && !row.barcode) {
      const first = nameRows.get(key(row.name));
      if (first)
        add(
          'name',
          `Same name as row ${first}, and neither has a barcode or product ID`,
        );
      else nameRows.set(key(row.name), row.row);
    }

    let match: ExistingProduct | null = null;
    if (row.id) {
      match = byId.get(row.id) ?? null;
      if (!match) {
        add(
          'id',
          'No product with this ID in this shop. Clear the ID to add it as a new product.',
        );
      }
    } else if (row.barcode) {
      match = byBarcode.get(row.barcode) ?? null;
    } else {
      // No ID or barcode: the product with the same name, if that is unambiguous.
      const named = byName.get(key(row.name)) ?? [];
      const withoutBarcode = named.filter((product) => !product.barcode);
      if (withoutBarcode.length === 1) {
        match = withoutBarcode[0] ?? null;
      } else if (withoutBarcode.length > 1) {
        add(
          'name',
          `${withoutBarcode.length} products are named “${row.name}”. Add the Product ID column (export your products to get it) to choose one.`,
        );
      } else if (named.length > 0) {
        add(
          'barcode',
          `“${row.name}” already exists with barcode ${named[0]?.barcode}. Add its barcode or product ID to update it.`,
        );
      }
    }

    if (match) {
      const holder = row.barcode ? byBarcode.get(row.barcode) : undefined;
      if (holder && holder.id !== match.id) {
        add(
          'barcode',
          `This barcode belongs to another product: “${holder.name}”`,
        );
      }
      const firstMatch = matchedRows.get(match.id);
      if (firstMatch)
        add('id', `Updates the same product as row ${firstMatch}`);
      else matchedRows.set(match.id, row.row);
      if (!allowsFractions(row.unit) && !isWholeNumber(match.stockQuantity)) {
        add(
          'unit',
          `${PRODUCT_UNIT_LABELS[row.unit]} are counted in whole numbers, but the stock is ${Number(match.stockQuantity)}`,
        );
      }
    }

    if (problems.length > 0) {
      issues.push(...problems);
      continue;
    }

    if (row.categoryName && !knownCategories.has(key(row.categoryName))) {
      if (!newCategories.has(key(row.categoryName)))
        newCategories.set(key(row.categoryName), row.categoryName);
    }

    const details: ImportDetails = {
      name: row.name,
      sinhalaName: sinhalaNames
        ? (row.sinhalaName ?? null)
        : (match?.sinhalaName ?? null),
      barcode: row.barcode ?? null,
      unit: row.unit,
      categoryName: row.categoryName ?? null,
      supplierName: row.supplierName || null,
      buyingPrice: row.buyingPrice,
      wholesalePrice: row.wholesalePrice,
      retailPrice: row.retailPrice,
      sellingPrice: row.sellingPrice,
      reorderLevel: reorderLevels
        ? (row.reorderLevel ?? null)
        : (match?.reorderLevel ?? null),
    };

    if (!match) {
      plan.creates.push({ row: row.row, details, stock: row.stock ?? '0.000' });
      continue;
    }

    const current: ImportDetails = {
      name: match.name,
      sinhalaName: match.sinhalaName,
      barcode: match.barcode,
      unit: match.unit,
      categoryName: match.categoryId
        ? (categoryNameById.get(match.categoryId) ?? null)
        : null,
      supplierName: match.supplierName,
      buyingPrice: match.buyingPrice,
      wholesalePrice: match.wholesalePrice,
      retailPrice: match.retailPrice,
      sellingPrice: match.sellingPrice,
      reorderLevel: match.reorderLevel,
    };
    const changes: Changes = {};
    for (const field of Object.keys(details) as (keyof ImportDetails)[]) {
      const before = current[field];
      const after = details[field];
      const same =
        field === 'categoryName'
          ? key(String(before ?? '')) === key(String(after ?? ''))
          : before === after;
      if (!same) changes[field] = { from: before, to: after };
    }
    if (Object.keys(changes).length === 0) plan.unchanged += 1;
    else plan.updates.push({ row: row.row, product: match, details, changes });
  }

  issues.sort((a, b) => a.row - b.row);
  plan.newCategories = [...newCategories.values()];
  return plan;
}
