import {
  adjustmentReasonsFor,
  adjustStockRequestSchema,
  allocateOldestFirst,
  receiveStockRequestSchema,
  sellingOptions,
  type StockBatch,
} from './stock';

const BATCH = '7c1f0d3e-6a1b-4c55-9f1e-2b8d8b7a6c01';

function batch(
  number: number,
  receivedAt: string,
  quantityOnHand: string,
  sellingPrice: string,
  retailPrice = sellingPrice,
): Pick<
  StockBatch,
  | 'id'
  | 'number'
  | 'receivedAt'
  | 'quantityOnHand'
  | 'sellingPrice'
  | 'retailPrice'
  | 'wholesalePrice'
> {
  return {
    id: `batch-${number}`,
    number,
    receivedAt,
    quantityOnHand,
    sellingPrice,
    retailPrice,
    wholesalePrice: '280.00',
  };
}

describe('sellingOptions', () => {
  it('gives one option per price, oldest stock first, skipping empty batches', () => {
    const options = sellingOptions([
      batch(3, '2026-03-01T00:00:00.000Z', '5.000', '300.00'),
      batch(2, '2026-02-01T00:00:00.000Z', '10.000', '350.00'),
      batch(1, '2026-01-01T00:00:00.000Z', '4.000', '300.00'),
      batch(4, '2026-04-01T00:00:00.000Z', '0.000', '400.00'),
    ]);
    expect(options).toEqual([
      expect.objectContaining({
        sellingPrice: '300.00',
        quantityOnHand: '9.000',
        batchIds: ['batch-1', 'batch-3'],
      }),
      expect.objectContaining({
        sellingPrice: '350.00',
        quantityOnHand: '10.000',
        batchIds: ['batch-2'],
      }),
    ]);
  });

  it('needs no choice when every batch has the same prices', () => {
    expect(
      sellingOptions([
        batch(1, '2026-01-01T00:00:00.000Z', '2.000', '300.00'),
        batch(2, '2026-02-01T00:00:00.000Z', '3.000', '300.00'),
      ]),
    ).toHaveLength(1);
  });

  it('keeps batches apart when only the MRP differs', () => {
    expect(
      sellingOptions([
        batch(1, '2026-01-01T00:00:00.000Z', '2.000', '300.00', '320.00'),
        batch(2, '2026-02-01T00:00:00.000Z', '3.000', '300.00', '350.00'),
      ]),
    ).toHaveLength(2);
  });
});

describe('allocateOldestFirst', () => {
  const batches = [
    batch(2, '2026-02-01T00:00:00.000Z', '2.500', '350.00'),
    batch(1, '2026-01-01T00:00:00.000Z', '1.200', '300.00'),
  ];

  it('takes from the oldest batch, then the next', () => {
    expect(allocateOldestFirst(batches, '3.000')).toEqual({
      allocations: [
        { batchId: 'batch-1', quantity: '1.200' },
        { batchId: 'batch-2', quantity: '1.800' },
      ],
      shortfall: '0.000',
    });
  });

  it('reports what the stock cannot cover', () => {
    expect(allocateOldestFirst(batches, '4.000').shortfall).toBe('0.300');
  });
});

describe('receiveStockRequestSchema', () => {
  const valid = {
    quantity: '24',
    buyingPrice: '300',
    wholesalePrice: '320',
    retailPrice: '350',
    sellingPrice: '340',
  };

  it('accepts a delivery and normalises amounts', () => {
    expect(receiveStockRequestSchema.parse(valid)).toMatchObject({
      quantity: '24.000',
      sellingPrice: '340.00',
    });
  });

  it('rejects zero, a price above the MRP and dates out of order', () => {
    const result = receiveStockRequestSchema.safeParse({
      ...valid,
      quantity: '0',
      sellingPrice: '360',
      manufacturedDate: '2026-05-01',
      expiryDate: '2026-04-01',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path[0])).toEqual([
      'quantity',
      'sellingPrice',
      'expiryDate',
    ]);
  });
});

describe('adjustStockRequestSchema', () => {
  it('allows only reasons that fit the direction', () => {
    expect(adjustmentReasonsFor('increase')).toEqual([
      'count_correction',
      'other',
    ]);
    const result = adjustStockRequestSchema.safeParse({
      batchId: BATCH,
      direction: 'increase',
      quantity: '2',
      reason: 'damaged',
    });
    expect(result.error?.issues[0]?.message).toBe(
      'Damaged can only remove stock',
    );
  });

  it('needs a note for "other"', () => {
    const result = adjustStockRequestSchema.safeParse({
      batchId: BATCH,
      direction: 'decrease',
      quantity: '1',
      reason: 'other',
    });
    expect(result.error?.issues[0]?.path).toEqual(['note']);
  });
});
