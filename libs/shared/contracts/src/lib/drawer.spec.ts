import {
  anyCashMoved,
  CASH_DENOMINATIONS,
  countedCents,
  type DrawerFlows,
  expectedInDrawer,
  netFlowCents,
  NO_FLOWS,
  nonZeroCounts,
} from './drawer';

describe('countedCents', () => {
  it('adds up the notes and coins', () => {
    expect(countedCents({ '5000': 2, '1000': 3, '100': 4, '10': 5 })).toBe(
      1_345_000,
    );
    expect(countedCents({ '20': 1, '5': 1, '2': 2, '1': 3 })).toBe(3_200);
  });

  it('counts nothing for an empty drawer', () => {
    expect(countedCents({})).toBe(0);
  });

  it('knows every Sri Lankan note and coin, largest first', () => {
    expect(CASH_DENOMINATIONS).toEqual([
      5000, 1000, 500, 100, 50, 20, 10, 5, 2, 1,
    ]);
  });
});

describe('nonZeroCounts', () => {
  it('keeps the notes and coins there are any of', () => {
    expect(nonZeroCounts({ '10': 5, '5000': 2, '100': 0, '1': 3 })).toEqual({
      '5000': 2,
      '10': 5,
      '1': 3,
    });
  });

  it('keeps nothing for an empty drawer', () => {
    expect(nonZeroCounts({})).toEqual({});
    expect(nonZeroCounts({ '500': 0 })).toEqual({});
  });
});

describe('expectedInDrawer', () => {
  it('adds cash that came in to the start and takes off cash that went out', () => {
    const flows: DrawerFlows = {
      salesCash: '25400.00',
      refundsCash: '1200.00',
      customerPayments: '3000.00',
      supplierPayments: '8500.00',
      cashIn: '2000.00',
      cashOut: '950.50',
    };
    expect(netFlowCents(flows)).toBe(1_974_950);
    expect(expectedInDrawer('5000.00', flows)).toBe('24749.50');
  });

  it('is the cash at the start when nothing moved', () => {
    expect(expectedInDrawer('5000.00', NO_FLOWS)).toBe('5000.00');
  });

  it('goes below zero when more went out than was there', () => {
    expect(
      expectedInDrawer('0.00', { ...NO_FLOWS, supplierPayments: '120.00' }),
    ).toBe('-120.00');
  });
});

describe('anyCashMoved', () => {
  it('is false when nothing came in or went out', () => {
    expect(anyCashMoved(NO_FLOWS)).toBe(false);
  });

  it('is true for any cash at all, even when it adds up to nothing', () => {
    expect(anyCashMoved({ ...NO_FLOWS, cashOut: '0.01' })).toBe(true);
    // A bill of 300 refunded in full: the drawer holds the same, but it moved.
    expect(
      anyCashMoved({ ...NO_FLOWS, salesCash: '300.00', refundsCash: '300.00' }),
    ).toBe(true);
  });
});
