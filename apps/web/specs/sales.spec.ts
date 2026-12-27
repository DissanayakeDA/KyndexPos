import { hasItemsToReturn, voidableToday } from '../src/components/sales';

const now = new Date().toISOString();
const lastWeek = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

const bill = {
  voidedAt: null as string | null,
  refundedTotal: '0.00',
  createdAt: now,
  lines: [
    { quantity: '2.000', returnedQuantity: '0.000' },
    { quantity: '1.500', returnedQuantity: '0.000' },
  ],
};

describe('voidableToday', () => {
  it('allows a bill of today with nothing given back', () => {
    expect(voidableToday(bill)).toBe(true);
  });

  it('refuses a bill of another day', () => {
    expect(voidableToday({ ...bill, createdAt: lastWeek })).toBe(false);
  });

  it('refuses a bill with a refund, even one that gave back nothing', () => {
    expect(voidableToday({ ...bill, refundedTotal: '10.00' })).toBe(false);
    expect(
      voidableToday({
        ...bill,
        lines: [
          { quantity: '2.000', returnedQuantity: '1.000' },
          { quantity: '1.500', returnedQuantity: '0.000' },
        ],
      }),
    ).toBe(false);
  });

  it('refuses a voided bill', () => {
    expect(
      voidableToday({ ...bill, voidedAt: now, refundedTotal: '0.00' }),
    ).toBe(false);
  });
});

describe('hasItemsToReturn', () => {
  it('is true while any item is left', () => {
    expect(hasItemsToReturn(bill)).toBe(true);
    expect(
      hasItemsToReturn({
        ...bill,
        lines: [
          { quantity: '2.000', returnedQuantity: '2.000' },
          { quantity: '1.500', returnedQuantity: '1.495' },
        ],
      }),
    ).toBe(true);
  });

  it('is false once everything is back, or the bill is voided', () => {
    expect(
      hasItemsToReturn({
        ...bill,
        lines: [
          { quantity: '2.000', returnedQuantity: '2.000' },
          { quantity: '1.500', returnedQuantity: '1.500' },
        ],
      }),
    ).toBe(false);
    expect(hasItemsToReturn({ ...bill, voidedAt: now })).toBe(false);
  });
});
