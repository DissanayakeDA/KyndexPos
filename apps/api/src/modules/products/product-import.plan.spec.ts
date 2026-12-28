import { describe, expect, it } from 'vitest';
import type { ProductImportRow } from '@kyndex-pos/shared-contracts';
import {
  type ExistingProduct,
  parseImportRows,
  planImport,
} from './product-import.plan';

const MILK_ID = '0b6c5f0e-3d0a-4b8e-9a51-6a1f5d2c9e01';
const RICE_ID = '7d3e1a42-5b6c-4f8d-8e90-1c2b3a4d5e6f';

const milk: ExistingProduct = {
  id: MILK_ID,
  name: 'Milk powder 400g',
  sinhalaName: 'කිරිපිටි 400g',
  barcode: '4792001',
  unit: 'pcs',
  categoryId: 'cat-dairy',
  supplierName: null,
  buyingPrice: '950.00',
  wholesalePrice: '1000.00',
  retailPrice: '1150.00',
  sellingPrice: '1100.00',
  stockQuantity: '12.000',
  reorderLevel: '6.000',
};
const rice: ExistingProduct = {
  ...milk,
  id: RICE_ID,
  name: 'Samba rice',
  barcode: null,
  unit: 'kg',
  categoryId: null,
  stockQuantity: '25.500',
};
const categories = [{ id: 'cat-dairy', name: 'Dairy' }];

function row(
  values: Partial<ProductImportRow> & { row: number },
): ProductImportRow {
  return {
    name: 'Milk powder 400g',
    unit: 'pcs',
    buyingPrice: '950.00',
    wholesalePrice: '1000.00',
    retailPrice: '1150.00',
    sellingPrice: '1100.00',
    categoryName: 'Dairy',
    ...values,
  };
}

describe('parseImportRows', () => {
  it('reports every problem with its row number and field', () => {
    const { rows, issues } = parseImportRows([
      {
        row: 2,
        name: 'Soap',
        buyingPrice: '10',
        wholesalePrice: '12',
        retailPrice: '15',
        sellingPrice: '14',
      },
      { row: 3, name: '', buyingPrice: 'abc' },
    ]);
    expect(rows).toHaveLength(1);
    expect(
      issues.filter((issue) => issue.row === 3).map((issue) => issue.field),
    ).toEqual(
      expect.arrayContaining(['name', 'buyingPrice', 'wholesalePrice']),
    );
  });
});

describe('planImport', () => {
  it('adds rows that match nothing, with their stock', () => {
    const plan = planImport(
      [row({ row: 2, barcode: '999', stock: '5.000' })],
      [milk],
      categories,
    );
    expect(plan.creates).toEqual([
      expect.objectContaining({ row: 2, stock: '5.000' }),
    ]);
    expect(plan.updates).toHaveLength(0);
  });

  it('updates the product with the same barcode, and counts unchanged rows', () => {
    const plan = planImport(
      [
        row({ row: 2, barcode: '4792001', sellingPrice: '1050.00' }),
        row({
          row: 3,
          id: RICE_ID,
          name: 'Samba rice',
          unit: 'kg',
          categoryName: undefined,
        }),
      ],
      [milk, rice],
      categories,
    );
    expect(plan.updates).toHaveLength(1);
    expect(plan.updates[0]?.changes).toEqual({
      sellingPrice: { from: '1100.00', to: '1050.00' },
    });
    expect(plan.unchanged).toBe(1);
  });

  it('matches category names ignoring case and lists new categories once', () => {
    const plan = planImport(
      [
        row({ row: 2, barcode: '4792001', categoryName: 'DAIRY' }),
        row({ row: 3, barcode: '1', categoryName: 'Snacks' }),
        row({ row: 4, barcode: '2', categoryName: 'snacks' }),
      ],
      [milk],
      categories,
    );
    expect(plan.unchanged).toBe(1);
    expect(plan.newCategories).toEqual(['Snacks']);
  });

  it('rejects duplicates in the file, unknown IDs and borrowed barcodes', () => {
    const plan = planImport(
      [
        row({ row: 2, barcode: '555' }),
        row({ row: 3, barcode: '555' }),
        row({ row: 4, id: '11111111-2222-4333-8444-555555555555' }),
        row({
          row: 5,
          id: RICE_ID,
          name: 'Samba rice',
          unit: 'kg',
          barcode: '4792001',
        }),
      ],
      [milk, rice],
      categories,
    );
    expect(plan.issues.map((issue) => [issue.row, issue.field])).toEqual([
      [3, 'barcode'],
      [4, 'id'],
      [5, 'barcode'],
    ]);
  });

  it('will not change a unit to whole numbers when the stock has a fraction', () => {
    const plan = planImport(
      [row({ row: 2, id: RICE_ID, name: 'Samba rice', unit: 'pcs' })],
      [rice],
      categories,
    );
    expect(plan.issues).toEqual([
      expect.objectContaining({ row: 2, field: 'unit' }),
    ]);
  });

  it('updates a product without a barcode by its name, ignoring case', () => {
    const plan = planImport(
      [
        row({
          row: 2,
          name: 'SAMBA RICE',
          unit: 'kg',
          categoryName: undefined,
        }),
      ],
      [rice],
      categories,
    );
    expect(plan.creates).toHaveLength(0);
    expect(plan.updates[0]?.product.id).toBe(RICE_ID);
  });

  it('does not guess between products by name', () => {
    const plan = planImport(
      [
        row({ row: 2, name: 'Samba rice', unit: 'kg' }),
        row({ row: 3, name: 'Milk powder 400g' }),
        row({ row: 4, name: 'Bread' }),
        row({ row: 5, name: 'bread' }),
      ],
      [rice, { ...rice, id: 'other-rice' }, milk],
      categories,
    );
    expect(plan.issues.map((issue) => [issue.row, issue.field])).toEqual([
      [2, 'name'],
      [3, 'barcode'],
      [5, 'name'],
    ]);
  });

  describe('reorder levels', () => {
    const milkRow = (values: Partial<ProductImportRow> = {}) =>
      row({ row: 2, barcode: '4792001', ...values });

    it('keeps them when the sheet has no Reorder level column', () => {
      const plan = planImport([milkRow()], [milk], categories);
      expect(plan.unchanged).toBe(1);
      expect(plan.updates).toHaveLength(0);
    });

    it('changes them, and an empty cell clears one, when the sheet has the column', () => {
      const changed = planImport(
        [milkRow({ reorderLevel: '10.000' })],
        [milk],
        categories,
        { reorderLevels: true },
      );
      expect(changed.updates[0]?.changes).toEqual({
        reorderLevel: { from: '6.000', to: '10.000' },
      });

      const cleared = planImport([milkRow()], [milk], categories, {
        reorderLevels: true,
      });
      expect(cleared.updates[0]?.changes).toEqual({
        reorderLevel: { from: '6.000', to: null },
      });
    });

    it('gives new products the one in the row', () => {
      const plan = planImport(
        [row({ row: 2, barcode: '999', reorderLevel: '4.000' })],
        [milk],
        categories,
        { reorderLevels: true },
      );
      expect(plan.creates[0]?.details.reorderLevel).toBe('4.000');
    });
  });

  describe('Sinhala names', () => {
    const milkRow = (values: Partial<ProductImportRow> = {}) =>
      row({ row: 2, barcode: '4792001', ...values });

    it('keeps them when the sheet has no Sinhala name column', () => {
      const plan = planImport([milkRow()], [milk], categories);
      expect(plan.unchanged).toBe(1);
      expect(plan.updates).toHaveLength(0);
    });

    it('changes them, and an empty cell clears one, when the sheet has the column', () => {
      const changed = planImport(
        [milkRow({ sinhalaName: 'අන්කර් කිරිපිටි 400g' })],
        [milk],
        categories,
        { sinhalaNames: true },
      );
      expect(changed.updates[0]?.changes).toEqual({
        sinhalaName: { from: 'කිරිපිටි 400g', to: 'අන්කර් කිරිපිටි 400g' },
      });

      const cleared = planImport([milkRow()], [milk], categories, {
        sinhalaNames: true,
      });
      expect(cleared.updates[0]?.changes).toEqual({
        sinhalaName: { from: 'කිරිපිටි 400g', to: null },
      });
    });

    it('gives new products the one in the row', () => {
      const plan = planImport(
        [row({ row: 2, barcode: '999', sinhalaName: 'සීනි 1kg' })],
        [milk],
        categories,
        { sinhalaNames: true },
      );
      expect(plan.creates[0]?.details.sinhalaName).toBe('සීනි 1kg');
    });
  });
});
