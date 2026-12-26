import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { CashForm } from '../src/app/(app)/cash/new/cash-form';

const recordCashMovementAction = vi.fn();
const push = vi.fn();
vi.mock('../src/app/(app)/cash/actions', () => ({
  recordCashMovementAction: (...args: unknown[]) =>
    recordCashMovementAction(...args),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const admins = [{ id: 'a1', fullName: 'Kasun Perera' }];

beforeEach(() => {
  recordCashMovementAction.mockReset();
  push.mockReset();
});

function fill(amount: string, note: string) {
  fireEvent.change(screen.getByLabelText(/^Amount/), {
    target: { value: amount },
  });
  fireEvent.change(screen.getByLabelText('What it was for'), {
    target: { value: note },
  });
}

const pressed = (group: HTMLElement) =>
  within(group)
    .getAllByRole('button')
    .filter((button) => button.getAttribute('aria-pressed') === 'true')
    .map((button) => button.textContent);

describe('CashForm', () => {
  it('takes cash out for lunch with the admin’s PIN, then shows the list', async () => {
    recordCashMovementAction.mockResolvedValue({
      ok: true,
      data: { id: 'm1' },
    });
    render(<CashForm initialType="out" approvers={admins} />);
    expect(pressed(screen.getByRole('group', { name: 'Reason' }))).toEqual([
      'Shop expense',
    ]);
    expect((screen.getByLabelText('Admin') as HTMLSelectElement).value).toBe(
      'a1',
    );
    fill('900', 'Lunch for 3 staff');
    const pin = screen.getByLabelText('Admin PIN') as HTMLInputElement;
    fireEvent.change(pin, { target: { value: '25a80' } });
    expect(pin.value).toBe('2580');

    fireEvent.click(screen.getByRole('button', { name: 'Take out Rs 900.00' }));
    expect(recordCashMovementAction).toHaveBeenCalledWith({
      clientRef: expect.any(String),
      type: 'out',
      reason: 'expense',
      amount: '900',
      note: 'Lunch for 3 staff',
      approval: { approverId: 'a1', pin: '2580' },
    });
    // The PIN is cleared as soon as it is sent.
    expect(pin.value).toBe('');
    await vi.waitFor(() =>
      expect(push).toHaveBeenCalledWith('/cash?recorded=m1'),
    );
  });

  it('offers the reasons that fit cash in, keeping one that fits both ways', () => {
    render(<CashForm initialType="out" approvers={null} />);
    const reasons = screen.getByRole('group', { name: 'Reason' });
    fireEvent.click(
      within(reasons).getByRole('button', { name: 'Owner or admin' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cash in' }));
    expect(
      within(reasons)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Float or change', 'Owner or admin', 'Other']);
    expect(pressed(reasons)).toEqual(['Owner or admin']);

    // Bank deposit only goes out: back to the first reason for cash in.
    fireEvent.click(screen.getByRole('button', { name: 'Cash out' }));
    fireEvent.click(
      within(reasons).getByRole('button', { name: 'Bank deposit' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cash in' }));
    expect(pressed(reasons)).toEqual(['Float or change']);
    expect(screen.getByLabelText('Amount put in')).toBeTruthy();
  });

  it('sends no approval for those who may move cash on their own', async () => {
    recordCashMovementAction.mockResolvedValue({
      ok: true,
      data: { id: 'm2' },
    });
    render(<CashForm initialType="in" approvers={null} />);
    expect(screen.queryByText('Admin approval')).toBeNull();
    fill('5000', 'Change for the day');
    fireEvent.click(screen.getByRole('button', { name: 'Put in Rs 5,000.00' }));
    expect(recordCashMovementAction).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'in',
        reason: 'float',
        amount: '5000',
        approval: undefined,
      }),
    );
    await vi.waitFor(() => expect(push).toHaveBeenCalled());
  });

  it('asks for the admin and PIN before sending', () => {
    render(
      <CashForm
        initialType="out"
        approvers={[...admins, { id: 'a2', fullName: 'Nadee' }]}
      />,
    );
    fill('900', 'Lunch');
    fireEvent.click(screen.getByRole('button', { name: 'Take out Rs 900.00' }));
    expect(recordCashMovementAction).not.toHaveBeenCalled();
    expect(
      screen.getByText('An admin must approve this with their PIN'),
    ).toBeTruthy();
    expect(screen.getByText('Choose the admin')).toBeTruthy();
    expect(screen.getByText('The admin types their PIN')).toBeTruthy();
  });

  it('checks the amount and what it was for before sending', () => {
    render(<CashForm initialType="out" approvers={null} />);
    fill('0', 'x');
    fireEvent.click(screen.getByRole('button', { name: 'Take out' }));
    expect(recordCashMovementAction).not.toHaveBeenCalled();
    expect(screen.getByText('Check the highlighted fields')).toBeTruthy();
    expect(screen.getByText('Enter the amount above zero')).toBeTruthy();
    expect(
      screen.getByText('Say what it was for, in a few words'),
    ).toBeTruthy();
  });

  it('shows a wrong PIN and puts the cursor back in the PIN', async () => {
    recordCashMovementAction.mockResolvedValue({
      ok: false,
      error: 'Wrong PIN for Kasun Perera. 4 tries left before it locks.',
      fieldErrors: { 'approval.pin': 'Wrong PIN' },
    });
    render(<CashForm initialType="out" approvers={admins} />);
    fill('900', 'Lunch for 3 staff');
    const pin = screen.getByLabelText('Admin PIN') as HTMLInputElement;
    fireEvent.change(pin, { target: { value: '1111' } });
    fireEvent.click(screen.getByRole('button', { name: 'Take out Rs 900.00' }));
    expect(
      await screen.findByText(
        'Wrong PIN for Kasun Perera. 4 tries left before it locks.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Wrong PIN')).toBeTruthy();
    expect(document.activeElement).toBe(pin);
    expect(push).not.toHaveBeenCalled();
  });

  it('cannot be sent when no admin has a PIN', () => {
    render(<CashForm initialType="out" approvers={[]} />);
    expect(
      screen.getByText(/No admin of this shop has an approval PIN/),
    ).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: 'Take out' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});
