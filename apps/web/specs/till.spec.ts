import type { SaleCatalogItem } from '@kyndex-pos/shared-contracts';
import {
  billFor,
  cashShortfallMove,
  checkQuantity,
  parseMoneyInput,
  paymentFor,
  quickCashAmounts,
  repriceLine,
  retailPriceFor,
  stockLeftFor,
  type TillLine,
} from '../src/app/(app)/pos/till-math';

const soap: SaleCatalogItem = {
  id: 'soap',
  name: 'Bath soap',
  barcode: '4790001',
  unit: 'pcs',
  stockQuantity: '14.000',
  batches: [
    {
      id: 'b1',
      number: 1,
      receivedAt: '2026-12-01T00:00:00.000Z',
      expiryDate: null,
      quantityOnHand: '10.000',
      sellingPrice: '300.00',
      retailPrice: '320.00',
      wholesalePrice: '270.00',
    },
    {
      id: 'b2',
      number: 2,
      receivedAt: '2026-12-08T00:00:00.000Z',
      expiryDate: null,
      quantityOnHand: '4.000',
      sellingPrice: '350.00',
      retailPrice: '370.00',
      wholesalePrice: '310.00',
    },
  ],
};

const line = (overrides: Partial<TillLine> = {}): TillLine => ({
  key: 'l1',
  product: soap,
  unitPrice: '300.00',
  quantity: '1',
  discountText: '',
  ...overrides,
});

describe('till inputs', () => {
  it('reads amounts as typed', () => {
    expect(parseMoneyInput('1,250.5')).toBe('1250.50');
    expect(parseMoneyInput('')).toBeNull();
    expect(parseMoneyInput('12.345')).toBeUndefined();
  });

  it('checks quantities against the unit', () => {
    expect(checkQuantity('2', 'pcs')).toEqual({ quantity: '2' });
    expect(checkQuantity('1.5', 'pcs')).toEqual({
      error: 'Whole numbers only',
    });
    expect(checkQuantity('1.25', 'kg')).toEqual({ quantity: '1.25' });
    expect(checkQuantity('0', 'kg')).toEqual({ error: 'Enter a quantity' });
  });
});

describe('till bill', () => {
  it('totals lines with discounts and the amount waived', () => {
    const { rows, totals } = billFor(
      [
        line({ quantity: '2', discountText: '10%' }),
        line({ key: 'l2', unitPrice: '350.00' }),
      ],
      '0',
    );
    expect(rows.map((row) => row.discount)).toEqual(['60.00', '0.00']);
    expect(totals.total).toBe('890.00');
  });

  it('flags discounts that cannot be read or are too big', () => {
    const { rows } = billFor(
      [line({ discountText: 'abc' }), line({ key: 'l2', discountText: '500' })],
      '',
    );
    expect(rows.map((row) => row.errors.discount)).toEqual([
      'Enter rupees or a %',
      'More than the item',
    ]);
  });

  it('counts stock left at a price across lines', () => {
    const lines = [line({ quantity: '8' }), line({ key: 'l2', quantity: '1' })];
    expect(stockLeftFor(lines[1], lines, 'retail')).toBe(2000);
  });

  it('moves a line to the same stock’s wholesale price and back', () => {
    const dear = line({ unitPrice: '350.00' });
    const wholesale = repriceLine(dear, 'retail', 'wholesale');
    expect(wholesale.unitPrice).toBe('310.00');
    expect(repriceLine(wholesale, 'wholesale', 'retail').unitPrice).toBe(
      '350.00',
    );
  });

  it('shows the MRP of the stock a line sells from, on either tier', () => {
    expect(retailPriceFor(line(), 'retail')).toBe('320.00');
    expect(retailPriceFor(line({ unitPrice: '310.00' }), 'wholesale')).toBe(
      '370.00',
    );
    expect(retailPriceFor(line({ unitPrice: '999.00' }), 'retail')).toBeNull();
  });
});

describe('till payment', () => {
  const fields = { cashReceived: '', cardAmount: '', cashNow: '' };

  it('takes cash, defaulting to the exact amount', () => {
    expect(
      paymentFor('150.00', { ...fields, method: 'cash' }, undefined),
    ).toEqual({
      payment: {
        method: 'cash',
        cashAmount: '150.00',
        cardAmount: '0.00',
        cashTendered: '150.00',
        customerId: undefined,
      },
    });
  });

  it('splits card and cash', () => {
    expect(
      paymentFor(
        '1500.00',
        {
          ...fields,
          method: 'card_cash',
          cardAmount: '1000',
          cashReceived: '1000',
        },
        undefined,
      ),
    ).toMatchObject({
      payment: {
        cashAmount: '500.00',
        cardAmount: '1000.00',
        cashTendered: '1000.00',
      },
    });
  });

  it('pays part now and leaves the rest owing', () => {
    expect(
      paymentFor(
        '1500.00',
        { ...fields, method: 'partial', cashNow: '400' },
        'c1',
      ),
    ).toMatchObject({
      payment: {
        method: 'partial',
        cashAmount: '400.00',
        cardAmount: '0.00',
        customerId: 'c1',
      },
    });
  });

  it('names the field it cannot read', () => {
    expect(
      paymentFor(
        '10.00',
        { ...fields, method: 'cash', cashReceived: 'ten' },
        undefined,
      ),
    ).toEqual({
      invalid: 'cashReceived',
    });
  });

  it('suggests the notes a customer hands over', () => {
    expect(quickCashAmounts('152.00')).toEqual([
      '152.00',
      '200.00',
      '500.00',
      '1000.00',
    ]);
    expect(quickCashAmounts('500.00')).toEqual([
      '500.00',
      '1000.00',
      '5000.00',
    ]);
  });
});

describe('cashShortfallMove', () => {
  const cash = (cashReceived: string) => ({
    method: 'cash' as const,
    cashReceived,
    cardAmount: '',
    cashNow: '',
  });

  it('makes a cash bill with no cash a credit bill', () => {
    expect(cashShortfallMove('944.00', cash(''))).toEqual({ method: 'credit' });
    expect(cashShortfallMove('944.00', cash('  '))).toEqual({
      method: 'credit',
    });
    expect(cashShortfallMove('944.00', cash('0'))).toEqual({
      method: 'credit',
    });
  });

  it('makes a cash bill with too little cash a partial payment', () => {
    expect(cashShortfallMove('944.00', cash('500'))).toEqual({
      method: 'partial',
      cashNow: '500.00',
    });
    expect(cashShortfallMove('1000.00', cash('999.99'))).toEqual({
      method: 'partial',
      cashNow: '999.99',
    });
  });

  it('leaves a bill alone when the cash covers it', () => {
    expect(cashShortfallMove('944.00', cash('944'))).toBeNull();
    expect(cashShortfallMove('944.00', cash('1,000'))).toBeNull();
  });

  it('leaves unreadable cash, free bills and other methods alone', () => {
    expect(cashShortfallMove('944.00', cash('12.345'))).toBeNull();
    expect(cashShortfallMove('0.00', cash(''))).toBeNull();
    expect(
      cashShortfallMove('944.00', { ...cash(''), method: 'card_cash' }),
    ).toBeNull();
  });
});
