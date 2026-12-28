import { describe, expect, it } from 'vitest';
import {
  createProductRequestSchema,
  moneySchema,
  parseUnit,
  productImportRowSchema,
  quantitySchema,
  updateProductRequestSchema,
} from './products';

const valid = {
  name: 'Anchor milk powder 400g',
  buyingPrice: '950',
  wholesalePrice: '1000',
  retailPrice: '1150',
  sellingPrice: '1100',
};

function issues(input: unknown) {
  const result = createProductRequestSchema.safeParse(input);
  return result.success
    ? {}
    : Object.fromEntries(
        result.error.issues.map((issue) => [
          issue.path.join('.'),
          issue.message,
        ]),
      );
}

describe('moneySchema', () => {
  const money = moneySchema('the price');

  it.each([
    ['1250', '1250.00'],
    ['1,250.5', '1250.50'],
    [1250.5, '1250.50'],
    ['0', '0.00'],
    ['007.10', '7.10'],
    [' 99.99 ', '99.99'],
  ])('normalises %j to %s', (input, expected) => {
    expect(money.parse(input)).toBe(expected);
  });

  it.each(['', '-1', '12.345', 'abc', '1e3', '1234567890123'])(
    'rejects %j',
    (input) => {
      expect(money.safeParse(input).success).toBe(false);
    },
  );
});

describe('quantitySchema', () => {
  it('keeps three decimals', () => {
    expect(quantitySchema('the stock').parse('2.5')).toBe('2.500');
  });
});

describe('createProductRequestSchema', () => {
  it('accepts a product and fills defaults', () => {
    const product = createProductRequestSchema.parse(valid);
    expect(product).toMatchObject({
      unit: 'pcs',
      startingStock: '0.000',
      sellingPrice: '1100.00',
    });
  });

  it('requires every price', () => {
    expect(issues({ name: 'Soap' })).toMatchObject({
      buyingPrice: 'Enter the buying price',
      wholesalePrice: 'Enter the wholesale price',
      retailPrice: 'Enter the retail price',
      sellingPrice: 'Enter our price',
    });
  });

  it('keeps our price at or below the retail price (MRP)', () => {
    expect(issues({ ...valid, sellingPrice: '1200' })).toEqual({
      sellingPrice: 'Our price cannot be more than the retail price (MRP)',
    });
    expect(issues({ ...valid, sellingPrice: '1150' })).toEqual({});
  });

  it('counts pieces in whole numbers but allows fractions by weight', () => {
    expect(issues({ ...valid, startingStock: '2.5' })).toEqual({
      startingStock: 'Pieces (pcs) are counted in whole numbers',
    });
    expect(issues({ ...valid, startingStock: '12' })).toEqual({});
    expect(issues({ ...valid, unit: 'kg', startingStock: '2.5' })).toEqual({});
  });

  it('takes an existing category or a new name, not both', () => {
    expect(
      issues({
        ...valid,
        categoryId: '6f1d9a52-8a3e-4c0e-9b9e-2f5d3c1a7b10',
        categoryName: 'Dairy',
      }),
    ).toEqual({
      categoryName: 'Choose a category or enter a new one, not both',
    });
  });

  it('rejects spaces in barcodes', () => {
    expect(issues({ ...valid, barcode: '4792 001' })).toHaveProperty('barcode');
  });

  it('takes an optional reorder level above 0, whole for pieces', () => {
    expect(createProductRequestSchema.parse(valid)).not.toHaveProperty(
      'reorderLevel',
    );
    expect(
      createProductRequestSchema.parse({ ...valid, reorderLevel: '6' }),
    ).toMatchObject({ reorderLevel: '6.000' });
    expect(issues({ ...valid, reorderLevel: '0' })).toEqual({
      reorderLevel: 'Enter a reorder level above 0, or leave it empty',
    });
    expect(issues({ ...valid, reorderLevel: '2.5' })).toEqual({
      reorderLevel: 'Pieces (pcs) are counted in whole numbers',
    });
    expect(issues({ ...valid, unit: 'kg', reorderLevel: '2.5' })).toEqual({});
  });

  it('takes an optional Sinhala name, trimmed', () => {
    expect(createProductRequestSchema.parse(valid)).not.toHaveProperty(
      'sinhalaName',
    );
    expect(
      createProductRequestSchema.parse({
        ...valid,
        sinhalaName: '  Anchor කිරිපිටි 400g ',
      }),
    ).toMatchObject({ sinhalaName: 'Anchor කිරිපිටි 400g' });
    expect(issues({ ...valid, sinhalaName: 'ක'.repeat(161) })).toEqual({
      sinhalaName: 'Sinhala name must be at most 160 characters',
    });
  });
});

describe('updateProductRequestSchema', () => {
  it('does not accept a stock change', () => {
    const product = updateProductRequestSchema.parse({
      ...valid,
      startingStock: '99',
    });
    expect(product).not.toHaveProperty('startingStock');
  });
});

describe('parseUnit', () => {
  it.each([
    ['pcs', 'pcs'],
    [' Kg ', 'kg'],
    ['Litres', 'l'],
    ['Pieces (pcs)', 'pcs'],
    ['Kilograms (kg)', 'kg'],
    ['nos', 'pcs'],
  ])('reads %j as %s', (text, unit) => {
    expect(parseUnit(text)).toBe(unit);
  });

  it('does not guess unknown units', () => {
    expect(parseUnit('bundle')).toBeUndefined();
  });
});

describe('productImportRowSchema', () => {
  it('accepts a row and keeps its row number', () => {
    expect(
      productImportRowSchema.parse({ ...valid, row: 5, stock: '3' }),
    ).toMatchObject({ row: 5, unit: 'pcs', stock: '3.000' });
  });

  it('reports the same rules as the product form', () => {
    const result = productImportRowSchema.safeParse({
      ...valid,
      row: 2,
      sellingPrice: '2000',
      stock: '1.5',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toEqual([
      'sellingPrice',
      'stock',
    ]);
  });

  it('checks the reorder level as the product form does', () => {
    expect(
      productImportRowSchema.parse({ ...valid, row: 3, reorderLevel: '10' }),
    ).toMatchObject({ reorderLevel: '10.000' });
    const result = productImportRowSchema.safeParse({
      ...valid,
      row: 3,
      reorderLevel: '-1',
    });
    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toEqual([
      'reorderLevel',
    ]);
  });

  it('takes the Sinhala name of a row', () => {
    expect(
      productImportRowSchema.parse({
        ...valid,
        row: 4,
        sinhalaName: 'කිරිපිටි 400g',
      }),
    ).toMatchObject({ sinhalaName: 'කිරිපිටි 400g' });
  });

  it('explains a bad product ID', () => {
    const result = productImportRowSchema.safeParse({
      ...valid,
      row: 2,
      id: 'abc',
    });
    expect(result.error?.issues[0]?.message).toMatch(/Product ID is not valid/);
  });
});
