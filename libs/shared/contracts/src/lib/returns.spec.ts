import {
  createSaleReturnRequestSchema,
  formatReturnNumber,
  planReturn,
  profitAfterReturns,
  type ReturnableSale,
  returnLineAmount,
  splitReturn,
} from './returns';

const ITEM_A = '0b6f7a8e-4a51-4a39-9d2c-1f0f5a3b7c01';
const ITEM_B = '0b6f7a8e-4a51-4a39-9d2c-1f0f5a3b7c02';

/** A cash bill: 2 × 150 and 1 × 152, less Rs 2 round off = Rs 450. */
function cashBill(overrides: Partial<ReturnableSale> = {}): ReturnableSale {
  return {
    total: '450.00',
    paidCash: '450.00',
    paidCard: '0.00',
    creditAmount: '0.00',
    refundedTotal: '0.00',
    lines: [
      { id: ITEM_A, quantity: '2.000', total: '300.00', returnedQuantity: '0' },
      { id: ITEM_B, quantity: '1.000', total: '152.00', returnedQuantity: '0' },
    ],
    returns: [],
    customerBalance: null,
    ...overrides,
  };
}

describe('formatReturnNumber', () => {
  it('pads to six digits after an R', () => {
    expect(formatReturnNumber(12)).toBe('R000012');
  });
});

describe('returnLineAmount', () => {
  it('gives back pieces that add up to the item total', () => {
    const line = { quantity: '3', total: '1000.00' };
    const pieces = [
      returnLineAmount(line, '0', '1'),
      returnLineAmount(line, '1', '1'),
      returnLineAmount(line, '2', '1'),
    ];
    expect(pieces).toEqual(['333.33', '333.34', '333.33']);
    expect(returnLineAmount(line, '0', '3')).toBe('1000.00');
  });

  it('works for weighed items', () => {
    const line = { quantity: '1.250', total: '600.00' };
    expect(returnLineAmount(line, '0', '0.5')).toBe('240.00');
    expect(returnLineAmount(line, '0.5', '0.75')).toBe('360.00');
  });

  it('keeps the item discount: a discounted item gives back what was paid', () => {
    // 2 × 300 less a 60 discount: 540 for the line.
    expect(returnLineAmount({ quantity: '2', total: '540.00' }, '0', '1')).toBe(
      '270.00',
    );
  });
});

describe('planReturn', () => {
  it('voids a whole bill for its total, keeping the round off back', () => {
    const plan = planReturn(cashBill(), [
      { saleItemId: ITEM_A, quantity: '2' },
      { saleItemId: ITEM_B, quantity: '1' },
    ]);
    expect(plan).toMatchObject({
      itemsAmount: '452.00',
      keptBack: '2.00',
      amount: '450.00',
      cashBack: '450.00',
      cardBack: '0.00',
      creditBack: '0.00',
      everything: true,
    });
  });

  it('refunds part of a bill at the items’ worth, and the rest last', () => {
    const first = planReturn(cashBill(), [
      { saleItemId: ITEM_B, quantity: '1' },
    ]);
    expect(first).toMatchObject({
      amount: '152.00',
      keptBack: '0.00',
      everything: false,
    });

    const after = cashBill({
      refundedTotal: '152.00',
      lines: [
        { id: ITEM_A, quantity: '2', total: '300.00', returnedQuantity: '0' },
        { id: ITEM_B, quantity: '1', total: '152.00', returnedQuantity: '1' },
      ],
      returns: [{ cashBack: '152.00', cardBack: '0.00', creditBack: '0.00' }],
    });
    const last = planReturn(after, [{ saleItemId: ITEM_A, quantity: '2' }]);
    expect(last).toMatchObject({
      itemsAmount: '300.00',
      amount: '298.00',
      keptBack: '2.00',
      everything: true,
    });
  });

  it('never gives back more than the bill was paid', () => {
    // Rs 95 waived off a Rs 1,095 bill: Rs 1,000 paid.
    const sale = cashBill({
      total: '1000.00',
      paidCash: '1000.00',
      lines: [
        { id: ITEM_A, quantity: '1', total: '1075.00', returnedQuantity: '0' },
        { id: ITEM_B, quantity: '2', total: '20.00', returnedQuantity: '0' },
      ],
    });
    const first = planReturn(sale, [{ saleItemId: ITEM_A, quantity: '1' }]);
    expect(first).toMatchObject({ amount: '1000.00', keptBack: '75.00' });

    const rest = planReturn(
      {
        ...sale,
        refundedTotal: '1000.00',
        lines: [
          {
            id: ITEM_A,
            quantity: '1',
            total: '1075.00',
            returnedQuantity: '1',
          },
          { id: ITEM_B, quantity: '2', total: '20.00', returnedQuantity: '0' },
        ],
      },
      [{ saleItemId: ITEM_B, quantity: '1' }],
    );
    expect(rest).toMatchObject({ amount: '0.00', keptBack: '10.00' });
  });
});

describe('splitReturn', () => {
  const partial = {
    paidCash: '400.00',
    paidCard: '0.00',
    creditAmount: '600.00',
    returns: [],
  };

  it('takes what the bill left owing off the account first', () => {
    expect(
      splitReturn('700.00', { ...partial, customerBalance: '600.00' }),
    ).toEqual({ creditBack: '600.00', cashBack: '100.00', cardBack: '0.00' });
  });

  it('gives back in cash what the customer already paid off', () => {
    expect(
      splitReturn('700.00', { ...partial, customerBalance: '200.00' }),
    ).toEqual({ creditBack: '200.00', cashBack: '500.00', cardBack: '0.00' });
    expect(
      splitReturn('300.00', {
        ...partial,
        paidCash: '0.00',
        creditAmount: '1000.00',
        customerBalance: '0.00',
      }),
    ).toEqual({ creditBack: '0.00', cashBack: '300.00', cardBack: '0.00' });
  });

  it('splits cash and card the way the bill was paid', () => {
    const cardCash = {
      paidCash: '400.00',
      paidCard: '600.00',
      creditAmount: '0.00',
      customerBalance: null,
    };
    expect(splitReturn('500.00', { ...cardCash, returns: [] })).toEqual({
      creditBack: '0.00',
      cashBack: '200.00',
      cardBack: '300.00',
    });
    expect(
      splitReturn('500.00', {
        ...cardCash,
        returns: [{ cashBack: '200.00', cardBack: '300.00', creditBack: '0' }],
      }),
    ).toEqual({ creditBack: '0.00', cashBack: '200.00', cardBack: '300.00' });
  });
});

describe('profitAfterReturns', () => {
  const sale = { total: '450.00', costTotal: '300.00' };

  it('is the bill profit when nothing came back', () => {
    expect(
      profitAfterReturns({ ...sale, refundedTotal: '0.00', returns: [] }),
    ).toBe('150.00');
  });

  it('is nothing when everything went back to stock', () => {
    expect(
      profitAfterReturns({
        ...sale,
        refundedTotal: '450.00',
        returns: [{ restockedCost: '300.00' }],
      }),
    ).toBe('0.00');
  });

  it('loses the cost of damaged goods', () => {
    expect(
      profitAfterReturns({
        ...sale,
        refundedTotal: '450.00',
        returns: [{ restockedCost: '200.00' }],
      }),
    ).toBe('-100.00');
  });
});

describe('createSaleReturnRequestSchema', () => {
  const valid = {
    clientRef: '9b2d4c1e-6f3a-4e8b-a1c2-3d4e5f607182',
    kind: 'refund',
    reason: 'Customer changed their mind',
    items: [{ saleItemId: ITEM_A, quantity: '1' }],
    expectedAmount: '150',
  };

  it('restocks by default', () => {
    const parsed = createSaleReturnRequestSchema.parse(valid);
    expect(parsed.items[0].restock).toBe(true);
    expect(parsed.expectedAmount).toBe('150.00');
  });

  it('needs a reason and each item once', () => {
    const result = createSaleReturnRequestSchema.safeParse({
      ...valid,
      reason: ' ',
      items: [valid.items[0], valid.items[0]],
    });
    expect(result.success).toBe(false);
    const paths = result.error?.issues.map((issue) => issue.path.join('.'));
    expect(paths).toEqual(
      expect.arrayContaining(['reason', 'items.1.saleItemId']),
    );
  });
});
