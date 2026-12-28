// @vitest-environment node
import { Workbook } from 'exceljs';
import type { ProductSummary } from '@kyndex-pos/shared-contracts';
import {
  cellText,
  headerKey,
  readProductSheet,
} from '../src/lib/product-sheet';
import {
  buildExportWorkbook,
  buildTemplateWorkbook,
  readUploadedWorkbook,
  WorkbookReadError,
} from '../src/lib/product-workbook';

const HEADER = [
  'Name',
  'Sinhala name',
  'Barcode',
  'Unit',
  'Category',
  'Supplier',
  'Buying price',
  'Wholesale price',
  'Retail price (MRP)',
  'Our price',
  'Stock',
  'Reorder level',
  'Product ID (leave as is)',
];

function product(overrides: Partial<ProductSummary> = {}): ProductSummary {
  return {
    id: '7c1f0d3e-6a1b-4c55-9f1e-2b8d8b7a6c01',
    shop: { id: 'b3c1f0d3-6a1b-4c55-9f1e-2b8d8b7a6c02', name: 'Main Street' },
    name: 'Milk powder 400g',
    sinhalaName: 'කිරිපිටි 400g',
    barcode: '0047920240112',
    unit: 'pcs',
    category: { id: 'c3c1f0d3-6a1b-4c55-9f1e-2b8d8b7a6c03', name: 'Dairy' },
    supplierName: 'Lanka Dairy',
    buyingPrice: '950.00',
    wholesalePrice: '1000.00',
    retailPrice: '1100.00',
    sellingPrice: '1050.50',
    stockQuantity: '12.000',
    reorderLevel: '6.000',
    stockPriceRange: { min: '1050.50', max: '1050.50' },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function toArrayBuffer(buffer: Buffer): ArrayBuffer {
  return buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength,
  ) as ArrayBuffer;
}

describe('cellText', () => {
  it('reads the cell types exceljs returns', () => {
    expect(cellText(null)).toBe('');
    expect(cellText('  Milk ')).toBe('Milk');
    expect(cellText(1250.5)).toBe('1250.5');
    expect(cellText(0.1 + 0.2)).toBe('0.3');
    expect(cellText(4792024011234)).toBe('4792024011234');
    expect(cellText({ richText: [{ text: 'Mi' }, { text: 'lk' }] })).toBe(
      'Milk',
    );
    expect(cellText({ formula: 'B2*2', result: 1900 })).toBe('1900');
    expect(cellText({ text: 'Link', hyperlink: 'https://x.test' })).toBe(
      'Link',
    );
    expect(cellText({ error: '#N/A' })).toBe('');
  });
});

describe('headerKey', () => {
  it('ignores case, spacing, punctuation and notes in brackets', () => {
    expect(headerKey('Retail price (MRP)')).toBe('retailprice');
    expect(headerKey(' buying_PRICE ')).toBe('buyingprice');
    expect(headerKey('Product ID (leave as is)')).toBe('productid');
  });
});

describe('readProductSheet', () => {
  it('maps columns by header, skips empty rows and cleans values', () => {
    const result = readProductSheet([
      [
        'MRP',
        'Product name',
        'Cost price',
        'Wholesale',
        'Our price',
        'Unit',
        'Shop',
      ],
      ['Rs 1,100', 'Milk', 950, 1000, 1050, 'Kilograms (kg)', 'Main Street'],
      [],
      [null, '', null],
      [260, 'Rice', 210, 225, 240, 'litres'],
    ]);
    expect(result.problems).toEqual([]);
    expect(result.rows).toEqual([
      {
        row: 2,
        retailPrice: '1,100',
        name: 'Milk',
        buyingPrice: '950',
        wholesalePrice: '1000',
        sellingPrice: '1050',
        unit: 'kg',
      },
      {
        row: 5,
        retailPrice: '260',
        name: 'Rice',
        buyingPrice: '210',
        wholesalePrice: '225',
        sellingPrice: '240',
        unit: 'l',
      },
    ]);
  });

  it('lists the columns the sheet has, filled or not', () => {
    const withLevels = readProductSheet([
      [...HEADER],
      ['Milk', '', '', 'pcs', '', '', 950, 1000, 1100, 1050, 12, '', ''],
    ]);
    expect(withLevels.fields).toContain('reorderLevel');
    expect(withLevels.fields).toContain('sinhalaName');
    expect(withLevels.rows[0]).not.toHaveProperty('reorderLevel');
    expect(withLevels.rows[0]).not.toHaveProperty('sinhalaName');

    // An older sheet, from before reorder levels and Sinhala names.
    const older = readProductSheet([
      HEADER.filter(
        (header) => header !== 'Reorder level' && header !== 'Sinhala name',
      ),
      ['Milk', '', 'pcs', '', '', 950, 1000, 1100, 1050, 12, ''],
    ]);
    expect(older.problems).toEqual([]);
    expect(older.fields).not.toContain('reorderLevel');
    expect(older.fields).not.toContain('sinhalaName');
  });

  it('reads a reorder level under its other names', () => {
    const { rows } = readProductSheet([
      [
        'Name',
        'Buying price',
        'Wholesale price',
        'MRP',
        'Our price',
        'Min stock',
      ],
      ['Milk', 950, 1000, 1100, 1050, 6],
    ]);
    expect(rows[0]?.reorderLevel).toBe('6');
  });

  it('reads the Sinhala name, under its other names too', () => {
    const { rows } = readProductSheet([
      [
        'Name',
        'Name in Sinhala',
        'Buying price',
        'Wholesale price',
        'MRP',
        'Our price',
      ],
      ['Milk powder 400g', ' කිරිපිටි 400g ', 950, 1000, 1100, 1050],
    ]);
    expect(rows[0]?.sinhalaName).toBe('කිරිපිටි 400g');
  });

  it('keeps an unknown unit as typed, for the API to report', () => {
    const { rows } = readProductSheet([HEADER, ['Eggs', '', '', 'dozen']]);
    expect(rows[0]?.unit).toBe('dozen');
  });

  it('reports missing and repeated columns', () => {
    expect(readProductSheet([['Name', 'Barcode'], ['Milk']]).problems).toEqual([
      'The sheet has no Buying price, Wholesale price, Retail price (MRP) or Our price columns. Start from the template.',
    ]);
    expect(
      readProductSheet([[...HEADER, 'MRP'], ['Milk']]).problems[0],
    ).toMatch(/"Retail price \(MRP\)" and "MRP" are both read as Retail price/);
    expect(readProductSheet([['Hello', 'World']]).problems).toEqual([
      'The first row must hold the column names, as in the template.',
    ]);
  });

  it('reports a sheet with no products', () => {
    expect(readProductSheet([HEADER, []]).problems).toEqual([
      'The sheet has no products below the column names.',
    ]);
  });
});

describe('workbooks', () => {
  it('reads an export back as import rows', async () => {
    const buffer = await buildExportWorkbook(
      [
        product(),
        product({
          id: 'd3c1f0d3-6a1b-4c55-9f1e-2b8d8b7a6c04',
          name: 'Rice',
          sinhalaName: null,
          barcode: null,
          unit: 'kg',
          category: null,
          supplierName: null,
          stockQuantity: '25.500',
          reorderLevel: null,
        }),
      ],
      { includeCost: true, categories: ['Dairy'] },
    );
    const { rows, problems } = readProductSheet(
      await readUploadedWorkbook(toArrayBuffer(buffer)),
    );
    expect(problems).toEqual([]);
    expect(rows).toEqual([
      {
        row: 2,
        name: 'Milk powder 400g',
        sinhalaName: 'කිරිපිටි 400g',
        barcode: '0047920240112',
        unit: 'pcs',
        categoryName: 'Dairy',
        supplierName: 'Lanka Dairy',
        buyingPrice: '950',
        wholesalePrice: '1000',
        retailPrice: '1100',
        sellingPrice: '1050.5',
        stock: '12',
        reorderLevel: '6',
        id: '7c1f0d3e-6a1b-4c55-9f1e-2b8d8b7a6c01',
      },
      {
        row: 3,
        name: 'Rice',
        unit: 'kg',
        buyingPrice: '950',
        wholesalePrice: '1000',
        retailPrice: '1100',
        sellingPrice: '1050.5',
        stock: '25.5',
        id: 'd3c1f0d3-6a1b-4c55-9f1e-2b8d8b7a6c04',
      },
    ]);
  });

  it('leaves out the buying price and adds the shop when asked', async () => {
    const buffer = await buildExportWorkbook([product({ buyingPrice: null })], {
      includeCost: false,
      includeShop: true,
    });
    const cells = await readUploadedWorkbook(toArrayBuffer(buffer));
    expect(cells[0]).not.toContain('Buying price');
    expect(cells[0]?.at(-1)).toBe('Shop');
  });

  it('builds a template with the columns, dropdowns and instructions', async () => {
    const buffer = await buildTemplateWorkbook(['Dairy', 'Rice & grains']);
    const workbook = new Workbook();
    await workbook.xlsx.load(toArrayBuffer(buffer));
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      'Products',
      'Lists',
      'Instructions',
      'Example',
    ]);
    const sheet = workbook.getWorksheet('Products');
    expect(sheet?.getRow(1).values).toEqual([undefined, ...HEADER]);
    // Unit and Category, after Name and Sinhala name.
    expect(sheet?.getCell('D2').dataValidation?.formulae).toEqual([
      'Lists!$A$2:$A$9',
    ]);
    expect(sheet?.getCell('E500').dataValidation?.formulae).toEqual([
      'Lists!$B$2:$B$3',
    ]);
    expect(workbook.getWorksheet('Lists')?.state).toBe('veryHidden');

    // The empty template reads as a sheet without products.
    const { problems } = readProductSheet(
      await readUploadedWorkbook(toArrayBuffer(buffer)),
    );
    expect(problems).toEqual([
      'The sheet has no products below the column names.',
    ]);
  });

  it('rejects files that are not workbooks', async () => {
    const text = new TextEncoder().encode('name,price\nMilk,100\n');
    await expect(
      readUploadedWorkbook(text.buffer as ArrayBuffer),
    ).rejects.toBeInstanceOf(WorkbookReadError);
  });
});
