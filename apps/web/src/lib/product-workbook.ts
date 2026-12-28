import { Workbook, type Worksheet } from 'exceljs';
import {
  PRODUCT_EXPORT_MAX_ROWS,
  PRODUCT_IMPORT_MAX_ROWS,
  PRODUCT_UNIT_LABELS,
  PRODUCT_UNITS,
  type ProductSummary,
} from '@kyndex-pos/shared-contracts';
import {
  type CellValue,
  PRODUCT_SHEET_COLUMNS,
  PRODUCT_SHEET_NAME,
  productToSheetValues,
  type SheetColumn,
} from './product-sheet';

/** Builds and reads product spreadsheets with exceljs. Server only. */

export const XLSX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const BRAND = 'FF092C4C';
const MUTED = 'FF646B72';
const LISTS_SHEET = 'Lists';

const MONEY_FORMAT = '#,##0.00';

interface WorkbookOptions {
  /** Leave out the buying price, for people who may not see cost prices. */
  includeCost: boolean;
  /** Add a Shop column, for a super admin's export of every shop. Ignored on import. */
  includeShop?: boolean;
  /** Categories offered in the Category dropdown. */
  categories?: readonly string[];
  /** The export stopped at PRODUCT_EXPORT_MAX_ROWS products: say so in the instructions. */
  truncated?: boolean;
}

/** The export: every product as a row, in the import layout. */
export async function buildExportWorkbook(
  products: readonly ProductSummary[],
  options: WorkbookOptions,
): Promise<Buffer> {
  const workbook = newWorkbook();
  const sheet = addProductsSheet(workbook, options);
  const columns = sheetColumns(options);

  for (const product of products) {
    const values = productToSheetValues(product);
    sheet.addRow([
      ...columns.map((column) => values[column.field]),
      ...(options.includeShop ? [product.shop.name] : []),
    ]);
  }
  addDropdowns(workbook, sheet, columns, options.categories ?? [], {
    rows: Math.max(products.length + 200, 500),
  });
  addInstructionsSheet(workbook, options);
  return toBuffer(workbook);
}

/** An empty sheet to fill in, with dropdowns and instructions. */
export async function buildTemplateWorkbook(
  categories: readonly string[],
): Promise<Buffer> {
  const workbook = newWorkbook();
  const options = { includeCost: true, categories };
  const sheet = addProductsSheet(workbook, options);
  addDropdowns(workbook, sheet, sheetColumns(options), categories, {
    rows: 1000,
  });
  addInstructionsSheet(workbook, options);
  return toBuffer(workbook);
}

function newWorkbook(): Workbook {
  const workbook = new Workbook();
  workbook.creator = 'Kyndex POS';
  workbook.created = new Date();
  return workbook;
}

function sheetColumns(options: WorkbookOptions): SheetColumn[] {
  return PRODUCT_SHEET_COLUMNS.filter(
    (column) => options.includeCost || column.field !== 'buyingPrice',
  );
}

function addProductsSheet(
  workbook: Workbook,
  options: WorkbookOptions,
): Worksheet {
  const sheet = workbook.addWorksheet(PRODUCT_SHEET_NAME, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  const columns = sheetColumns(options);

  sheet.columns = [
    ...columns.map((column) => ({
      header: column.header,
      key: column.field,
      width: column.width,
      style:
        column.kind === 'money'
          ? { numFmt: MONEY_FORMAT }
          : column.kind === 'code'
            ? { numFmt: '@' } // Text, so barcodes keep leading zeros.
            : {},
    })),
    ...(options.includeShop
      ? [{ header: 'Shop', key: 'shop', width: 24 }]
      : []),
  ];

  const header = sheet.getRow(1);
  header.height = 22;
  header.eachCell((cell, index) => {
    const column = columns[index - 1];
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: column ? BRAND : MUTED },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal:
        column?.kind === 'money' || column?.kind === 'quantity'
          ? 'right'
          : 'left',
    };
    if (column?.note) cell.note = column.note;
  });
  const idColumn = columns.findIndex((column) => column.field === 'id') + 1;
  if (idColumn > 0) sheet.getColumn(idColumn).font = { color: { argb: MUTED } };
  return sheet;
}

/** Unit and Category dropdowns. Category still accepts new names. */
function addDropdowns(
  workbook: Workbook,
  sheet: Worksheet,
  columns: readonly SheetColumn[],
  categories: readonly string[],
  { rows }: { rows: number },
) {
  const lists = workbook.addWorksheet(LISTS_SHEET, { state: 'veryHidden' });
  lists.getColumn(1).values = ['Unit', ...PRODUCT_UNITS];
  lists.getColumn(2).values = ['Category', ...categories];

  const unitAt = columns.findIndex((column) => column.field === 'unit') + 1;
  const categoryAt =
    columns.findIndex((column) => column.field === 'categoryName') + 1;
  const last = Math.min(rows, PRODUCT_IMPORT_MAX_ROWS) + 1;
  for (let row = 2; row <= last; row++) {
    sheet.getCell(row, unitAt).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [`${LISTS_SHEET}!$A$2:$A$${PRODUCT_UNITS.length + 1}`],
      showErrorMessage: true,
      errorStyle: 'stop',
      errorTitle: 'Unit',
      error: `Choose one of: ${PRODUCT_UNITS.join(', ')}`,
    };
    if (categories.length > 0) {
      sheet.getCell(row, categoryAt).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [`${LISTS_SHEET}!$B$2:$B$${categories.length + 1}`],
        // A name that is not in the list is a new category, so allow it.
        showErrorMessage: false,
      };
    }
  }
}

function addInstructionsSheet(workbook: Workbook, options: WorkbookOptions) {
  const sheet = workbook.addWorksheet('Instructions');
  sheet.columns = [
    { key: 'a', width: 24 },
    { key: 'b', width: 12 },
    { key: 'c', width: 90 },
  ];
  const title = sheet.addRow(['Importing products']);
  title.font = { bold: true, size: 14, color: { argb: BRAND } };
  sheet.addRow([]);

  const steps = [
    `1. Fill in the ${PRODUCT_SHEET_NAME} sheet: one product per row, below the column names. Do not rename or remove the column names.`,
    '2. Save the file as an Excel workbook (.xlsx).',
    '3. In Kyndex POS, open Products → Import, choose the file and check the preview before importing.',
    `4. Nothing is saved if any row has a problem: the preview lists each one with its row number. At most ${PRODUCT_IMPORT_MAX_ROWS.toLocaleString('en-GB')} products per file.`,
    '',
    'Updating products: export the products, change the rows and import the file again. A row with a Product ID updates that product. A row without one updates the product with the same barcode, or the product with the same name when neither has a barcode; otherwise it is added as a new product.',
    'Stock is only used for new products. Change the stock of an existing product through stock entries.',
    'Reorder level: a product shows as low stock in the stock alerts once its stock falls to this or below. Empty a cell to remove the alert. A file without the Reorder level column keeps the levels the products have.',
    'Sinhala name: printed on bills in place of the name, when the receipt settings print Sinhala names. Empty a cell to remove it. A file without the Sinhala name column keeps the Sinhala names the products have.',
  ];
  for (const step of steps) {
    const row = sheet.addRow([step]);
    sheet.mergeCells(row.number, 1, row.number, 3);
    row.alignment = { wrapText: true, vertical: 'top' };
    if (step) row.height = step.length > 110 ? 32 : 18;
  }

  sheet.addRow([]);
  const head = sheet.addRow(['Column', 'Required', 'What to enter']);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BRAND } };
  });
  const what: Record<string, string> = {
    name: 'Product name, up to 160 characters.',
    sinhalaName:
      'Optional. The name in Sinhala letters, up to 160 characters, for example කිරිපිටි 400g.',
    barcode:
      'Letters, numbers and symbols, no spaces. Unique in the shop. Leave empty if the product has none.',
    unit: `How the product is counted: ${PRODUCT_UNITS.map((unit) => `${unit} (${PRODUCT_UNIT_LABELS[unit].replace(/ \(.*\)$/, '').toLowerCase()})`).join(', ')}. Empty means pcs. kg, g, l, ml and m allow decimals.`,
    categoryName:
      'Pick from the list or type a new name: a new category is created.',
    supplierName: 'Who supplies the product. Optional.',
    buyingPrice: 'What the shop pays the supplier, for example 950 or 950.50.',
    wholesalePrice: 'Price for wholesale customers.',
    retailPrice: 'Marked retail price (MRP) printed on the item.',
    sellingPrice:
      'The price charged at the till. Not more than the retail price (MRP).',
    stock: 'Starting stock of a new product, in its unit. Empty means 0.',
    reorderLevel:
      'Optional. The stock at which the product shows as low, in its unit, for example 6. Empty means no low stock alert.',
    id: 'Filled in by the export. Leave it unchanged, or empty for a new product.',
  };
  for (const column of sheetColumns({ includeCost: true })) {
    const row = sheet.addRow([
      column.header,
      column.required ? 'Yes' : 'No',
      what[column.field] ?? '',
    ]);
    row.alignment = { wrapText: true, vertical: 'top' };
  }

  sheet.addRow([]);
  const example = sheet.addRow([
    'See the Example sheet for filled-in rows. Only the Products sheet is imported.',
  ]);
  sheet.mergeCells(example.number, 1, example.number, 3);
  example.font = { italic: true };

  if (options.truncated) {
    sheet.addRow([]);
    const note = sheet.addRow([
      `This export holds the first ${PRODUCT_EXPORT_MAX_ROWS.toLocaleString('en-GB')} products only. Filter the product list by category to export the rest.`,
    ]);
    sheet.mergeCells(note.number, 1, note.number, 3);
    note.font = { bold: true, color: { argb: 'FFCC0000' } };
  }

  if (!options.includeCost) {
    sheet.addRow([]);
    const note = sheet.addRow([
      'This export leaves out buying prices, which your account may not see.',
    ]);
    sheet.mergeCells(note.number, 1, note.number, 3);
    note.font = { italic: true, color: { argb: MUTED } };
  }

  addExampleSheet(workbook);
}

/** Two filled-in rows, laid out like the Products sheet. */
function addExampleSheet(workbook: Workbook) {
  const sheet = workbook.addWorksheet('Example');
  sheet.columns = sheetColumns({ includeCost: true }).map((column) => ({
    header: column.header,
    key: column.field,
    width: column.width,
    style: column.kind === 'money' ? { numFmt: MONEY_FORMAT } : {},
  }));
  sheet.getRow(1).font = { bold: true };
  sheet.addRow({
    name: 'Full cream milk powder 400g',
    sinhalaName: 'කිරිපිටි 400g',
    barcode: '4792024011234',
    unit: 'pcs',
    categoryName: 'Dairy',
    supplierName: 'Lanka Dairy Distributors',
    buyingPrice: 950,
    wholesalePrice: 1000,
    retailPrice: 1100,
    sellingPrice: 1050,
    stock: 24,
    reorderLevel: 6,
  });
  sheet.addRow({
    name: 'Red raw rice',
    sinhalaName: 'රතු කැකුළු හාල්',
    unit: 'kg',
    categoryName: 'Rice & grains',
    buyingPrice: 210,
    wholesalePrice: 225,
    retailPrice: 260,
    sellingPrice: 240,
    stock: 50.5,
    reorderLevel: 10,
  });
}

async function toBuffer(workbook: Workbook): Promise<Buffer> {
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** A file name such as products-main-street-2026-12-24.xlsx. */
export function xlsxFileName(prefix: string, shopName?: string): string {
  const shop = (shopName ?? '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const date = new Date().toISOString().slice(0, 10);
  return [prefix, shop, date].filter(Boolean).join('-') + '.xlsx';
}

/** Response headers for downloading a workbook. */
export function xlsxHeaders(fileName: string): HeadersInit {
  return {
    'content-type': XLSX_CONTENT_TYPE,
    'content-disposition': `attachment; filename="${fileName}"`,
    'cache-control': 'private, no-store',
  };
}

/** Largest .xlsx accepted for import. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
/** Largest total size of the files inside it, against zip bombs. */
const MAX_UNZIPPED_BYTES = 60 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 2_000;

export class WorkbookReadError extends Error {}

/**
 * Reads the Products sheet of an uploaded .xlsx (or its first sheet) as rows of
 * cell values. Throws `WorkbookReadError` with a message for the person.
 */
export async function readUploadedWorkbook(
  data: ArrayBuffer,
): Promise<CellValue[][]> {
  const buffer = Buffer.from(data);
  checkZip(buffer);

  const workbook = new Workbook();
  try {
    await workbook.xlsx.load(data);
  } catch {
    throw new WorkbookReadError(
      'This file could not be read. Save it as an Excel workbook (.xlsx) and try again.',
    );
  }
  const sheet =
    workbook.worksheets.find(
      (candidate) =>
        candidate.name.trim().toLowerCase() ===
        PRODUCT_SHEET_NAME.toLowerCase(),
    ) ?? workbook.worksheets.find((candidate) => candidate.state === 'visible');
  if (!sheet)
    throw new WorkbookReadError(
      `The file has no ${PRODUCT_SHEET_NAME} sheet. Start from the template.`,
    );

  const rows: CellValue[][] = [];
  sheet.eachRow({ includeEmpty: true }, (row, rowNumber) => {
    const cells: CellValue[] = [];
    row.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
      cells[columnNumber - 1] = cell.value;
    });
    rows[rowNumber - 1] = cells;
  });
  // Rows exceljs skipped (never written) are empty.
  return Array.from(rows, (row) => row ?? []);
}

/**
 * Checks the zip directory of an .xlsx before unpacking it: a small file must
 * not unpack to gigabytes.
 */
function checkZip(buffer: Buffer) {
  const notExcel = new WorkbookReadError(
    'This is not an Excel workbook. Save the file as .xlsx and try again.',
  );
  // End of central directory record: 22 bytes plus a comment of up to 64 KiB.
  let end = -1;
  for (
    let at = buffer.length - 22;
    at >= Math.max(0, buffer.length - 22 - 0xffff);
    at--
  ) {
    if (buffer.readUInt32LE(at) === 0x06054b50) {
      end = at;
      break;
    }
  }
  if (end < 0) throw notExcel;

  const entries = buffer.readUInt16LE(end + 10);
  const directoryOffset = buffer.readUInt32LE(end + 16);
  if (entries === 0xffff || directoryOffset === 0xffffffff) throw notExcel; // ZIP64: never an .xlsx this size.
  if (entries > MAX_ZIP_ENTRIES)
    throw new WorkbookReadError('This workbook has too many parts to import.');

  let at = directoryOffset;
  let total = 0;
  for (let index = 0; index < entries; index++) {
    if (at + 46 > buffer.length || buffer.readUInt32LE(at) !== 0x02014b50)
      throw notExcel;
    total += buffer.readUInt32LE(at + 24);
    at +=
      46 +
      buffer.readUInt16LE(at + 28) +
      buffer.readUInt16LE(at + 30) +
      buffer.readUInt16LE(at + 32);
  }
  if (total > MAX_UNZIPPED_BYTES)
    throw new WorkbookReadError(
      'This workbook is too large to import. Keep only the Products sheet, or split it into smaller files.',
    );
}
