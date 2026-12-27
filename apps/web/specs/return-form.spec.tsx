import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { SaleDetail } from '@kyndex-pos/shared-contracts';
import { ReturnForm } from '../src/app/(app)/sales/[id]/return/return-form';

const createReturnAction = vi.fn();
vi.mock('../src/app/(app)/sales/actions', () => ({
  createReturnAction: (...args: unknown[]) => createReturnAction(...args),
}));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const sale: SaleDetail = {
  id: 's1',
  number: 12,
  shop: { id: 'shop', name: 'Test shop' },
  cashier: { id: 'u1', fullName: 'Amaya' },
  customer: null,
  priceTier: 'retail',
  paymentMethod: 'cash',
  itemCount: 1,
  subtotal: '600.00',
  discountTotal: '0.00',
  roundOff: '0.00',
  total: '600.00',
  paidCash: '600.00',
  paidCard: '0.00',
  creditAmount: '0.00',
  costTotal: null,
  profit: null,
  reprintCount: 0,
  voidedAt: null,
  refundedTotal: '0.00',
  createdAt: new Date().toISOString(),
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
      costTotal: null,
      batches: [],
      returnedQuantity: '0.000',
    },
  ],
  cashTendered: '600.00',
  changeDue: '0.00',
  cardReference: null,
  note: null,
  customerBalanceAfter: null,
  customerBalance: null,
  returns: [],
};

const admins = [{ id: 'a1', fullName: 'Kasun Perera' }];

beforeEach(() => createReturnAction.mockReset());

describe('ReturnForm approval', () => {
  it('shows no approval box for those who may refund on their own', () => {
    render(
      <ReturnForm settings={null} sale={sale} kind="refund" approvers={null} />,
    );
    expect(screen.queryByText('Admin approval')).toBeNull();
  });

  it('asks for the admin and their PIN before sending', () => {
    render(
      <ReturnForm
        settings={null}
        sale={sale}
        kind="refund"
        approvers={[...admins, { id: 'a2', fullName: 'Nadee' }]}
      />,
    );
    expect(screen.getByText('Admin approval')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Red raw rice'), {
      target: { value: '1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Refund Rs 200.00' }));
    expect(screen.getByText('Choose the admin')).toBeTruthy();
    expect(screen.getByText('The admin types their PIN')).toBeTruthy();
    expect(createReturnAction).not.toHaveBeenCalled();
  });

  it('sends the approval, picks the only admin, and keeps only digits', async () => {
    createReturnAction.mockResolvedValue({
      ok: false,
      error: 'Wrong PIN for Kasun Perera. 4 tries left before it locks.',
      fieldErrors: { 'approval.pin': 'Wrong PIN' },
    });
    render(
      <ReturnForm
        settings={null}
        sale={sale}
        kind="refund"
        approvers={admins}
      />,
    );
    expect((screen.getByLabelText('Admin') as HTMLSelectElement).value).toBe(
      'a1',
    );
    fireEvent.change(screen.getByLabelText('Red raw rice'), {
      target: { value: '1' },
    });
    fireEvent.change(screen.getByLabelText('Reason'), {
      target: { value: 'Wrong size' },
    });
    const pin = screen.getByLabelText('Admin PIN') as HTMLInputElement;
    fireEvent.change(pin, { target: { value: '25a80' } });
    expect(pin.value).toBe('2580');
    fireEvent.click(screen.getByRole('button', { name: 'Refund Rs 200.00' }));
    expect(createReturnAction).toHaveBeenCalledWith(
      's1',
      expect.objectContaining({
        expectedAmount: '200.00',
        approval: { approverId: 'a1', pin: '2580' },
      }),
    );
    // The PIN is cleared as soon as it is sent.
    expect(pin.value).toBe('');
    expect(
      await screen.findByText(
        'Wrong PIN for Kasun Perera. 4 tries left before it locks.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Wrong PIN')).toBeTruthy();
    expect(document.activeElement).toBe(pin);
  });

  it('cannot be sent when no admin has a PIN', () => {
    render(
      <ReturnForm settings={null} sale={sale} kind="refund" approvers={[]} />,
    );
    expect(
      screen.getByText(/No admin of this shop has an approval PIN/),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Red raw rice'), {
      target: { value: '1' },
    });
    expect(
      (
        screen.getByRole('button', {
          name: 'Refund Rs 200.00',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });
});
