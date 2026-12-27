import { fromCents, multiplyCents, sumMoney, toCents } from './money';
import {
  computeBill,
  createSaleRequestSchema,
  formatBillNumber,
  parseDiscount,
  paymentIssues,
  priceOptions,
  type SaleBatch,
  splitPayment,
  suggestedRoundOff,
} from './sales';

const batch = (overrides: Partial<SaleBatch>): SaleBatch => ({
  id: 'b1',
  number: 1,
  receivedAt: '2026-12-01T00:00:00.000Z',
  expiryDate: null,
  quantityOnHand: '10.000',
  sellingPrice: '300.00',
  retailPrice: '320.00',
  wholesalePrice: '280.00',
  ...overrides,
});

describe('money', () => {
  it('converts amounts without floating point errors', () => {
    expect(toCents('0.10')).toBe(10);
    expect(toCents('1,250.5'.replace(',', ''))).toBe(125050);
    expect(fromCents(30)).toBe('0.30');
    expect(fromCents(-250)).toBe('-2.50');
    expect(sumMoney(['0.10', '0.20'])).toBe('0.30');
  });

  it('multiplies quantity by price, rounding half up', () => {
    expect(multiplyCents('3', '152.00')).toBe(45600);
    expect(multiplyCents('1.5', '333.33')).toBe(50000);
    expect(multiplyCents('0.250', '1180.00')).toBe(29500);
  });
});

describe('bill totals', () => {
  it('takes item discounts and the amount waived off the items', () => {
    const bill = computeBill(
      [
        { quantity: '2', unitPrice: '75.50', discount: '1.00' },
        { quantity: '1', unitPrice: '1.00' },
      ],
      '2.00',
    );
    expect(bill).toEqual({
      lines: [
        { gross: '151.00', discount: '1.00', total: '150.00' },
        { gross: '1.00', discount: '0.00', total: '1.00' },
      ],
      subtotal: '152.00',
      discountTotal: '1.00',
      beforeRoundOff: '151.00',
      roundOff: '2.00',
      total: '149.00',
    });
  });

  it('suggests rounding down to Rs 10', () => {
    expect(suggestedRoundOff('152.00')).toBe('2.00');
    expect(suggestedRoundOff('151.00')).toBe('1.00');
    expect(suggestedRoundOff('1238.50')).toBe('8.50');
    expect(suggestedRoundOff('150.00')).toBe('0.00');
    expect(suggestedRoundOff('0.00')).toBe('0.00');
  });

  it('reads discounts in rupees or as a percentage', () => {
    expect(parseDiscount('25', '300.00')).toBe('25.00');
    expect(parseDiscount('10%', '305.00')).toBe('30.50');
    expect(parseDiscount('', '300.00')).toBe('0.00');
    expect(parseDiscount('120%', '300.00')).toBeNull();
    expect(parseDiscount('abc', '300.00')).toBeNull();
  });

  it('prints bill numbers with leading zeros', () => {
    expect(formatBillNumber(123)).toBe('000123');
    expect(formatBillNumber(1234567)).toBe('1234567');
  });
});

describe('price options', () => {
  const batches = [
    batch({
      id: 'new',
      number: 2,
      receivedAt: '2026-12-08T00:00:00.000Z',
      sellingPrice: '350.00',
      wholesalePrice: '280.00',
    }),
    batch({ id: 'old', number: 1 }),
    batch({
      id: 'empty',
      number: 3,
      quantityOnHand: '0.000',
      sellingPrice: '400.00',
    }),
  ];

  it('offers one retail price per batch price, oldest first', () => {
    expect(priceOptions(batches, 'retail')).toEqual([
      {
        unitPrice: '300.00',
        retailPrice: '320.00',
        quantityOnHand: '10.000',
        batchIds: ['old'],
      },
      {
        unitPrice: '350.00',
        retailPrice: '320.00',
        quantityOnHand: '10.000',
        batchIds: ['new'],
      },
    ]);
  });

  it('joins batches with the same wholesale price', () => {
    expect(priceOptions(batches, 'wholesale')).toEqual([
      {
        unitPrice: '280.00',
        retailPrice: '320.00',
        quantityOnHand: '20.000',
        batchIds: ['old', 'new'],
      },
    ]);
  });
});

describe('payment', () => {
  const pay = (
    method: Parameters<typeof paymentIssues>[1]['method'],
    extra = {},
  ) =>
    paymentIssues('1500.00', {
      method,
      cashAmount: '0.00',
      cardAmount: '0.00',
      ...extra,
    }).map((issue) => issue.path);

  it('accepts each method paid in full', () => {
    expect(
      pay('cash', { cashAmount: '1500.00', cashTendered: '2000.00' }),
    ).toEqual([]);
    expect(pay('card', { cardAmount: '1500.00' })).toEqual([]);
    expect(
      pay('card_cash', { cardAmount: '1000.00', cashAmount: '500.00' }),
    ).toEqual([]);
    expect(pay('credit', { customerId: 'c' })).toEqual([]);
    expect(pay('partial', { cashAmount: '500.00', customerId: 'c' })).toEqual(
      [],
    );
  });

  it('refuses amounts that do not add up', () => {
    expect(pay('cash', { cashAmount: '1400.00' })).toEqual(['cashAmount']);
    expect(
      pay('cash', { cashAmount: '1500.00', cashTendered: '1000.00' }),
    ).toEqual(['cashTendered']);
    expect(pay('card_cash', { cardAmount: '1500.00' })).toEqual(['cardAmount']);
    expect(
      pay('card_cash', { cardAmount: '1000.00', cashAmount: '400.00' }),
    ).toEqual(['cashAmount']);
    expect(pay('partial', { cashAmount: '1500.00', customerId: 'c' })).toEqual([
      'cashAmount',
    ]);
  });

  it('needs a customer when money is left owing', () => {
    expect(pay('credit')).toEqual(['customerId']);
    expect(pay('partial', { cardAmount: '200.00' })).toEqual(['customerId']);
  });

  it('works out the change and what is left owing', () => {
    expect(
      splitPayment('1500.00', {
        method: 'cash',
        cashAmount: '1500.00',
        cardAmount: '0',
        cashTendered: '2000',
      }),
    ).toEqual({
      cash: '1500.00',
      card: '0.00',
      credit: '0.00',
      tendered: '2000.00',
      change: '500.00',
    });
    expect(
      splitPayment('1500.00', {
        method: 'partial',
        cashAmount: '400',
        cardAmount: '100',
      }),
    ).toMatchObject({ credit: '1000.00', change: '0.00' });
  });
});

describe('sale request', () => {
  const sale = {
    clientRef: '7f1c4c0e-2b7a-4d7e-9a53-2f0a4f1d9e11',
    lines: [
      {
        productId: '3b8f0c1e-9d2a-4c3b-8e7f-1a2b3c4d5e6f',
        unitPrice: '151',
        quantity: '1',
      },
    ],
    roundOff: '1',
    paymentMethod: 'cash',
    cashAmount: '150',
    cashTendered: '200',
    expectedTotal: '150',
  };

  it('accepts a bill whose total matches the till', () => {
    const parsed = createSaleRequestSchema.parse(sale);
    expect(parsed).toMatchObject({
      priceTier: 'retail',
      roundOff: '1.00',
      cardAmount: '0.00',
      expectedTotal: '150.00',
    });
    expect(parsed.lines[0].discount).toBe('0.00');
  });

  it('refuses a total that differs from the till', () => {
    const result = createSaleRequestSchema.safeParse({
      ...sale,
      expectedTotal: '151',
    });
    expect(result.success).toBe(false);
  });

  it('refuses waiving more than the limit', () => {
    const result = createSaleRequestSchema.safeParse({
      ...sale,
      roundOff: '101',
      expectedTotal: '50',
      cashAmount: '50',
    });
    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toEqual([
      'roundOff',
    ]);
  });

  it('refuses a discount above the item total', () => {
    const result = createSaleRequestSchema.safeParse({
      ...sale,
      lines: [{ ...sale.lines[0], discount: '200' }],
    });
    expect(result.error?.issues[0].path).toEqual(['lines', 0, 'discount']);
  });
});
