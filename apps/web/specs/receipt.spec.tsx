import { render, screen } from '@testing-library/react';
import type { SaleDetail, SaleReturn } from '@kyndex-pos/shared-contracts';
import { Receipt, ReturnSlip } from '../src/components/receipt';

const refund: SaleReturn = {
  id: 'r1',
  number: 3,
  kind: 'refund',
  amount: '200.00',
  creditBack: '120.00',
  cashBack: '80.00',
  cardBack: '0.00',
  customerBalanceAfter: '30.00',
  costTotal: '150.00',
  restockedCost: '150.00',
  reason: 'Wrong size',
  createdBy: { id: 'u1', fullName: 'Amaya' },
  approvedBy: null,
  createdAt: '2026-12-25T05:00:00.000Z',
  items: [
    {
      saleItemId: 'l1',
      productName: 'Red raw rice',
      unit: 'kg',
      quantity: '1.000',
      amount: '200.00',
      restock: true,
    },
  ],
};

const sale: SaleDetail = {
  id: 's1',
  number: 12,
  shop: { id: 'shop', name: 'Test shop' },
  cashier: { id: 'u1', fullName: 'Amaya' },
  customer: { id: 'c1', name: 'Nimal', phone: null },
  priceTier: 'retail',
  paymentMethod: 'partial',
  itemCount: 1,
  subtotal: '600.00',
  discountTotal: '0.00',
  roundOff: '0.00',
  total: '600.00',
  paidCash: '400.00',
  paidCard: '0.00',
  creditAmount: '200.00',
  costTotal: '450.00',
  profit: '150.00',
  reprintCount: 0,
  voidedAt: null,
  refundedTotal: '200.00',
  createdAt: '2026-12-25T04:00:00.000Z',
  lines: [
    {
      id: 'l1',
      lineNo: 1,
      productId: 'p1',
      productName: 'Red raw rice',
      unit: 'kg',
      quantity: '3.000',
      unitPrice: '200.00',
      retailPrice: '200.00',
      gross: '600.00',
      discount: '0.00',
      total: '600.00',
      costTotal: '450.00',
      batches: [],
      returnedQuantity: '1.000',
    },
  ],
  cashTendered: '400.00',
  changeDue: '0.00',
  cardReference: null,
  note: null,
  customerBalanceAfter: '200.00',
  customerBalance: '30.00',
  returns: [refund],
};

describe('ReturnSlip', () => {
  it('shows what came back and how it was given back', () => {
    render(<ReturnSlip sale={sale} saleReturn={refund} />);
    expect(screen.getByLabelText('Refund R000003')).toBeTruthy();
    expect(
      screen.getByText('For bill 000012 of', { exact: false }),
    ).toBeTruthy();
    expect(screen.getByText('Rs 200.00')).toBeTruthy();
    expect(screen.getByText('Off the account')).toBeTruthy();
    expect(screen.getByText('Balance owed')).toBeTruthy();
    expect(screen.getByText('Reason: Wrong size')).toBeTruthy();
    expect(screen.queryByText('DUPLICATE')).toBeNull();
    expect(screen.queryByText('Round off kept')).toBeNull();
    expect(screen.queryByText(/Approved by/)).toBeNull();
  });

  it('names the admin who approved it', () => {
    render(
      <ReturnSlip
        sale={sale}
        saleReturn={{
          ...refund,
          approvedBy: { id: 'a1', fullName: 'Kasun Perera' },
        }}
      />,
    );
    expect(screen.getByText('Approved by: Kasun Perera')).toBeTruthy();
  });

  it('marks copies DUPLICATE', () => {
    render(
      <ReturnSlip
        sale={sale}
        saleReturn={refund}
        duplicate
        printedAt="2026-12-25T06:00:00.000Z"
      />,
    );
    expect(screen.getByText('DUPLICATE')).toBeTruthy();
  });
});

describe('Receipt after returns', () => {
  it('says how much refunds gave back', () => {
    render(<Receipt sale={sale} />);
    expect(
      screen.getByText('Rs 200.00 given back by refunds', { exact: false }),
    ).toBeTruthy();
    expect(screen.queryByText('VOIDED')).toBeNull();
  });

  it('marks a voided bill', () => {
    render(
      <Receipt
        sale={{
          ...sale,
          voidedAt: '2026-12-25T05:00:00.000Z',
          refundedTotal: '600.00',
        }}
      />,
    );
    expect(screen.getByText('VOIDED')).toBeTruthy();
    expect(
      screen.getByText('This bill was voided', { exact: false }),
    ).toBeTruthy();
  });
});
