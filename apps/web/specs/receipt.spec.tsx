import { render, screen } from '@testing-library/react';
import {
  defaultReceiptSettings,
  type ReceiptSettings,
  type SaleDetail,
  type SaleReturn,
} from '@kyndex-pos/shared-contracts';
import { Receipt, ReturnSlip } from '../src/components/receipt';

const english: ReceiptSettings = {
  ...defaultReceiptSettings({ id: 'shop', name: 'Test shop' }),
  language: 'en',
};

const riceBack: SaleReturn['items'][number] = {
  saleItemId: 'l1',
  productName: 'Red raw rice',
  productSinhalaName: null,
  unit: 'kg',
  quantity: '1.000',
  amount: '200.00',
  restock: true,
};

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
  items: [riceBack],
};

const riceLine: SaleDetail['lines'][number] = {
  id: 'l1',
  lineNo: 1,
  productId: 'p1',
  productName: 'Red raw rice',
  productSinhalaName: null,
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
  lines: [riceLine],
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
    render(<ReturnSlip sale={sale} saleReturn={refund} settings={english} />);
    expect(screen.getByLabelText('Refund R000003')).toBeTruthy();
    expect(screen.getByText(/For bill 000012 · 2026-12-25/)).toBeTruthy();
    expect(screen.getByText('Rs.200.00')).toBeTruthy();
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
        settings={english}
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
        settings={english}
        duplicate
        printedAt="2026-12-25T06:00:00.000Z"
      />,
    );
    expect(screen.getByText('DUPLICATE')).toBeTruthy();
  });
});

describe('Receipt after returns', () => {
  it('says how much refunds gave back', () => {
    render(<Receipt sale={sale} settings={english} />);
    expect(
      screen.getByText('Rs.200.00 given back by refunds', { exact: false }),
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
        settings={english}
      />,
    );
    expect(screen.getByText('VOIDED')).toBeTruthy();
    expect(
      screen.getByText('This bill was voided', { exact: false }),
    ).toBeTruthy();
  });
});

describe('Sinhala item names', () => {
  const RICE = 'රතු කැකුළු හාල්';
  const twoItems: SaleDetail = {
    ...sale,
    lines: [
      { ...riceLine, productSinhalaName: RICE },
      {
        ...riceLine,
        id: 'l2',
        lineNo: 2,
        productName: 'Bath soap 100g',
        productSinhalaName: null,
      },
    ],
  };
  const names = (container: HTMLElement) =>
    [...container.querySelectorAll('.receipt__item-name')].map((name) => [
      name.textContent,
      name.getAttribute('lang'),
    ]);

  it('prints them where the product has one, and the name for the rest', () => {
    // English labels, but the shop prints Sinhala names, as by default.
    const { container } = render(
      <Receipt sale={twoItems} settings={english} />,
    );
    expect(names(container)).toEqual([
      [RICE, 'si'],
      ['Bath soap 100g', null],
    ]);
  });

  it('prints product names when the shop chooses them', () => {
    const { container } = render(
      <Receipt
        sale={twoItems}
        settings={{ ...english, itemNames: 'product' }}
      />,
    );
    expect(names(container)).toEqual([
      ['Red raw rice', null],
      ['Bath soap 100g', null],
    ]);
  });

  it('names what came back on a refund slip as on the bill', () => {
    const { container } = render(
      <ReturnSlip
        sale={twoItems}
        saleReturn={{
          ...refund,
          items: [{ ...riceBack, productSinhalaName: RICE }],
        }}
        settings={english}
      />,
    );
    expect(names(container)).toEqual([[RICE, 'si']]);
  });
});

describe('Receipt with the shop’s settings', () => {
  const settings: ReceiptSettings = {
    ...defaultReceiptSettings({ id: 'shop', name: 'Test shop' }),
    name: 'Yuro Prime Mart',
    address: '15/B1, Senasungoda\nPugoda',
    phone: '0740220141',
    logo: 'data:image/png;base64,iVBORw0KGgo=',
  };

  it('prints the logo, name, address, phone and greeting', () => {
    const { container } = render(<Receipt sale={sale} settings={settings} />);
    expect(screen.getByText('Yuro Prime Mart')).toBeTruthy();
    expect(screen.queryByText('Test shop')).toBeNull();
    expect(screen.getByText('15/B1, Senasungoda')).toBeTruthy();
    expect(screen.getByText('Pugoda')).toBeTruthy();
    expect(screen.getByText('Tel : 0740220141')).toBeTruthy();
    expect(
      container.querySelector('img.receipt__logo')?.getAttribute('src'),
    ).toBe(settings.logo);
    expect(screen.getByText('ස්තූතියි, නැවත එන්න.')).toBeTruthy();
    expect(screen.getByText('Software by KyndexPos')).toBeTruthy();
    expect(screen.getByText('Tel : 0761 628 686')).toBeTruthy();
  });

  it('labels the bill in Sinhala, with MRP and our price for each item', () => {
    render(<Receipt sale={sale} settings={settings} />);
    expect(screen.getByText('මුළු මුදල :')).toBeTruthy();
    expect(screen.getByText('අපේ මිල')).toBeTruthy();
    expect(screen.getByText('x 3.00')).toBeTruthy();
    expect(
      screen.getByText('PARTIAL PAYMENT', { selector: 'span' }),
    ).toBeTruthy();
  });

  it('prints the shop’s own greeting, and the bill number as a barcode', () => {
    const { container } = render(
      <Receipt
        sale={sale}
        settings={{ ...settings, greeting: 'Come again!\nOpen 7am to 9pm' }}
      />,
    );
    expect(screen.getByText('Come again!')).toBeTruthy();
    expect(screen.getByText('Open 7am to 9pm')).toBeTruthy();
    expect(
      container.querySelectorAll('svg.receipt__barcode rect').length,
    ).toBeGreaterThan(10);
    expect(screen.getAllByText('000012').length).toBeGreaterThan(0);
  });

  it('prints the shop’s name and the defaults without settings', () => {
    render(<Receipt sale={{ ...sale, customer: null }} />);
    expect(screen.getByText('Test shop')).toBeTruthy();
    expect(screen.getByText('Walk-in Customer', { exact: false })).toBeTruthy();
    expect(screen.getByText('ස්තූතියි, නැවත එන්න.')).toBeTruthy();
  });
});
