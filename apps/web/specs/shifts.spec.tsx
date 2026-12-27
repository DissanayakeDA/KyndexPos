import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import type {
  CashMovement,
  Permission,
  Shift,
  ShiftFigures,
  ShiftReport,
  ShiftStatus,
} from '@kyndex-pos/shared-contracts';
import { EndForm } from '../src/app/(app)/shifts/[id]/end/end-form';
import ShiftPage from '../src/app/(app)/shifts/[id]/page';
import { PrintShiftReportButton } from '../src/app/(app)/shifts/[id]/print-report-button';
import { StartForm } from '../src/app/(app)/shifts/start/start-form';
import {
  CountsTable,
  differenceText,
  formatSigned,
} from '../src/components/drawer';
import { ShiftReportSlip } from '../src/components/receipt';
import { ShiftGate } from '../src/components/shift-gate';
import { readCounts, shiftLink, tillAccess } from '../src/lib/shifts';

const startShiftAction = vi.fn();
const endShiftAction = vi.fn();
const shiftReportAction = vi.fn();
const printSoon = vi.fn<(afterPrint?: () => void) => void>();
const push = vi.fn();
const refresh = vi.fn();
const currentUser = vi.fn();
const loadShift = vi.fn();
vi.mock('../src/lib/auth/session', () => ({
  getCurrentUser: () => currentUser(),
  can: (user: { permissions: string[] }, ...needed: string[]) =>
    needed.every((permission) => user.permissions.includes(permission)),
}));
vi.mock('../src/app/(app)/shifts/load', () => ({
  loadShift: (id: string) => loadShift(id),
}));
vi.mock('../src/app/(app)/shifts/actions', () => ({
  startShiftAction: (...args: unknown[]) => startShiftAction(...args),
  endShiftAction: (...args: unknown[]) => endShiftAction(...args),
  shiftReportAction: (...args: unknown[]) => shiftReportAction(...args),
}));
vi.mock('../src/lib/receipt-settings', () => ({
  loadReceiptSettings: () => Promise.resolve(null),
}));
// Paper shows where it is drawn; the print dialog is a call to look at.
vi.mock('../src/components/print', () => ({
  PrintArea: ({ children }: { children: ReactNode }) => (
    <div data-testid="paper">{children}</div>
  ),
  printSoon: (afterPrint?: () => void) => printSoon(afterPrint),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh }),
}));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const shop = { id: 'shop', name: 'Test shop' };
const nimal = { id: 'u1', fullName: 'Nimal' };
const cashier = (id: string, extra: Permission[] = []) => ({
  id,
  permissions: ['sales:create', ...extra] as Permission[],
});

const noShift: ShiftStatus = { shop, open: null, takeOver: null };
const nimalsShift: ShiftStatus = {
  shop,
  open: { id: 's1', cashier: nimal, openedAt: '2026-12-27T02:30:00.000Z' },
  takeOver: null,
};
const handover: ShiftStatus = {
  shop,
  open: null,
  takeOver: {
    shiftId: 's1',
    cashier: nimal,
    closedAt: '2026-12-27T06:30:00.000Z',
    counted: '5300.00',
  },
};

const openShift: Shift = {
  id: 's1',
  shop,
  cashier: nimal,
  openedAt: '2026-12-27T02:30:00.000Z',
  opening: '5000.00',
  openingCounts: { '1000': 5 },
  takenOver: false,
  openingCheck: null,
  closedAt: null,
  closedBy: null,
  counted: null,
  closingCounts: null,
  note: null,
  figures: null,
};

/** What an admin sees of the same shift so far. */
const soFar: ShiftFigures = {
  salesCash: '4800.00',
  refundsCash: '0.00',
  customerPayments: '0.00',
  supplierPayments: '0.00',
  cashIn: '0.00',
  cashOut: '200.00',
  expected: '9600.00',
  difference: null,
};

/** Nimal's shift once it has ended: 20 short, after a start 50 short. */
const endedShift: Shift = {
  ...openShift,
  closedAt: '2026-12-27T06:30:00.000Z',
  closedBy: nimal,
  counted: '9580.00',
  closingCounts: { '1000': 9, '500': 1, '50': 1, '20': 1, '10': 1 },
  note: 'Gave change from my purse',
};
const endedForAdmin: Shift = {
  ...endedShift,
  openingCheck: { expected: '5050.00', difference: '-50.00' },
  figures: { ...soFar, difference: '-20.00' },
};

/** What happened on the drawer in that shift: it adds up to `soFar`. */
const teaMoney: CashMovement = {
  id: 'm1',
  shop,
  type: 'out',
  reason: 'expense',
  amount: '200.00',
  note: 'Tea for the staff',
  createdAt: '2026-12-27T04:10:00.000Z',
  createdBy: nimal,
  approvedBy: { id: 'u9', fullName: 'Admin' },
};
const cashiersReport: ShiftReport = {
  shift: endedShift,
  bills: {
    count: 7,
    total: '7300.00',
    discounts: '150.00',
    roundOff: '0.00',
    cash: '4800.00',
    card: '1500.00',
    credit: '1000.00',
  },
  returns: {
    voids: 1,
    voidsAmount: '500.00',
    refunds: 0,
    refundsAmount: '0.00',
    cash: '0.00',
    card: '500.00',
    credit: '0.00',
  },
  payments: {
    customersCash: '0.00',
    customersCard: '400.00',
    suppliersCash: '0.00',
  },
  movements: [teaMoney],
};
const adminsReport: ShiftReport = { ...cashiersReport, shift: endedForAdmin };

/** Each line of the printed slip, as "label | value". */
function slipLines(): string[] {
  return Array.from(document.querySelectorAll('.receipt__row')).map((row) =>
    Array.from(row.children)
      .map((cell) => cell.textContent?.trim())
      .join(' | '),
  );
}

beforeEach(() => {
  startShiftAction.mockReset();
  endShiftAction.mockReset();
  shiftReportAction.mockReset();
  printSoon.mockReset();
  push.mockReset();
  refresh.mockReset();
});

function type(label: string | RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe('tillAccess', () => {
  it('lets a cashier bill on their own shift only', () => {
    expect(tillAccess(cashier('u1'), nimalsShift)).toEqual({ kind: 'open' });
    expect(tillAccess(cashier('u2'), nimalsShift)).toEqual({
      kind: 'other',
      cashierName: 'Nimal',
    });
    expect(tillAccess(cashier('u2'), noShift)).toEqual({ kind: 'start' });
  });

  it('lets those who manage the drawer bill at any time', () => {
    const admin = cashier('u9', ['cash:manage']);
    expect(tillAccess(admin, noShift)).toEqual({ kind: 'open' });
    expect(tillAccess(admin, nimalsShift)).toEqual({ kind: 'open' });
  });
});

describe('shiftLink', () => {
  it('starts a shift when none is open, and ends the user’s own', () => {
    expect(shiftLink(cashier('u2'), noShift)).toEqual({
      href: '/shifts/start',
      label: 'Start shift',
    });
    expect(shiftLink(cashier('u1'), nimalsShift)).toEqual({
      href: '/shifts/s1/end',
      label: 'End shift',
    });
    expect(shiftLink(cashier('u2', ['cash:manage']), nimalsShift)).toBeNull();
  });
});

describe('readCounts', () => {
  it('keeps the notes and coins there are any of', () => {
    expect(readCounts({ '1000': ' 3 ', '100': '', '10': '0' })).toEqual({
      counts: { '1000': 3 },
      problems: {},
    });
  });

  it('flags what is not a whole number', () => {
    expect(readCounts({ '100': '2.5', '50': 'x' }).problems).toEqual({
      'counts.100': 'Enter a whole number',
      'counts.50': 'Enter a whole number',
    });
  });
});

describe('ShiftGate', () => {
  it('sends a cashier off shift to start one', () => {
    render(<ShiftGate access={{ kind: 'start' }} doing="bill" />);
    expect(screen.getByText('Start your shift first')).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Start shift' }).getAttribute('href'),
    ).toBe('/shifts/start');
  });

  it('says whose shift is open', () => {
    render(
      <ShiftGate
        access={{ kind: 'other', cashierName: 'Nimal' }}
        doing="bill"
      />,
    );
    expect(screen.getByText('Nimal’s shift is open')).toBeTruthy();
    expect(
      screen.getByText(
        'Nimal or an admin needs to end it. Then start your shift, and you can bill.',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Start shift' })).toBeNull();
  });
});

describe('StartForm', () => {
  it('starts with the drawer counted, then goes to the till', async () => {
    startShiftAction.mockResolvedValue({ ok: true, data: { id: 's2' } });
    render(<StartForm takeOver={null} />);
    type('How many of Rs 1,000.00', '4');
    type('How many of Rs 100.00', '10');
    expect(screen.getAllByText('Rs 5,000.00').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Start shift' }));
    expect(startShiftAction).toHaveBeenCalledWith({
      clientRef: expect.any(String),
      counts: { '1000': 4, '100': 10 },
    });
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/pos'));
  });

  it('starts with the last shift’s count in one click', async () => {
    startShiftAction.mockResolvedValue({ ok: true, data: { id: 's2' } });
    render(<StartForm takeOver={handover.takeOver} />);
    expect(screen.getByText(/Nimal counted/)).toBeTruthy();
    expect(
      screen.getByText(/No cash has come in or gone out since/),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: 'Start with Rs 5,300.00' }),
    );
    expect(startShiftAction).toHaveBeenCalledWith({
      clientRef: expect.any(String),
      takeOverFrom: 's1',
    });
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/pos'));
  });

  it('shows a count against the last shift’s, to start with what is there', () => {
    render(<StartForm takeOver={handover.takeOver} />);
    type('How many of Rs 1,000.00', '5');
    type('How many of Rs 100.00', '2');
    type('How many of Rs 50.00', '1');
    expect(screen.getByText('Against Nimal’s count')).toBeTruthy();
    expect(screen.getByText('Short Rs 50.00')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Start with my count' }),
    ).toBeTruthy();
  });

  it('asks for whole numbers of notes and coins', () => {
    render(<StartForm takeOver={null} />);
    type('How many of Rs 100.00', '2.5');
    expect(screen.getByText('Enter how many as whole numbers.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Start shift' }));
    expect(startShiftAction).not.toHaveBeenCalled();
    expect(
      screen
        .getByLabelText('How many of Rs 100.00')
        .getAttribute('aria-invalid'),
    ).toBe('true');
  });

  it('shows why it was refused and fetches the drawer again', async () => {
    startShiftAction.mockResolvedValue({
      ok: false,
      error:
        'Cash came in or went out of the drawer since that count. Count the drawer to start your shift.',
    });
    render(<StartForm takeOver={handover.takeOver} />);
    fireEvent.click(
      screen.getByRole('button', { name: 'Start with Rs 5,300.00' }),
    );
    expect(
      await screen.findByText(/Cash came in or went out of the drawer/),
    ).toBeTruthy();
    expect(refresh).toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });
});

describe('EndForm', () => {
  it('lets a cashier count blind, then prints the report and shows the shift', async () => {
    endShiftAction.mockResolvedValue({
      ok: true,
      data: { shift: endedShift, report: cashiersReport },
    });
    render(<EndForm shift={openShift} cancelHref="/pos" settings={null} />);
    expect(screen.queryByText('Should be in the drawer')).toBeNull();
    expect(screen.queryByText('Difference')).toBeNull();
    expect(screen.getByText(/leave it all in the drawer/)).toBeTruthy();
    expect(
      screen.getByText('Cash at the start').parentElement?.textContent,
    ).toBe('Cash at the startRs 5,000.00');

    type('How many of Rs 5,000.00', '1');
    type('How many of Rs 1,000.00', '4');
    type('Note (optional)', '  Gave change from my purse  ');
    fireEvent.click(
      screen.getByRole('button', { name: 'End shift and print' }),
    );
    expect(endShiftAction).toHaveBeenCalledWith('s1', {
      clientRef: expect.any(String),
      counts: { '5000': 1, '1000': 4 },
      note: 'Gave change from my purse',
    });

    // The report prints first: the cashier's copy, without the check.
    const paper = await screen.findByTestId('paper');
    expect(paper.textContent).toContain('SHIFT REPORT');
    expect(slipLines()).toContain('Counted at the end | Rs.9,580.00');
    expect(paper.textContent).not.toContain('Should be in the drawer');
    expect(printSoon).toHaveBeenCalledTimes(1);
    expect(
      (await screen.findByRole('button', { name: 'Printing…' })).hasAttribute(
        'disabled',
      ),
    ).toBe(true);
    expect(push).not.toHaveBeenCalled();

    // Once the print dialog closes, the shift's page.
    act(() => printSoon.mock.calls[0][0]?.());
    expect(push).toHaveBeenCalledWith('/shifts/s1?ended=1');
  });

  it('shows the shift straight away when its report cannot be read', async () => {
    endShiftAction.mockResolvedValue({
      ok: true,
      data: { shift: endedShift, report: null },
    });
    render(<EndForm shift={openShift} cancelHref="/pos" settings={null} />);
    type('How many of Rs 1,000.00', '4');
    fireEvent.click(
      screen.getByRole('button', { name: 'End shift and print' }),
    );
    await vi.waitFor(() =>
      expect(push).toHaveBeenCalledWith('/shifts/s1?ended=1'),
    );
    expect(printSoon).not.toHaveBeenCalled();
    expect(screen.queryByTestId('paper')).toBeNull();
  });

  it('shows an admin what should be there, and how far the count is off', () => {
    render(
      <EndForm
        shift={{ ...openShift, figures: soFar }}
        cancelHref="/shifts/s1"
        settings={null}
      />,
    );
    expect(screen.getByText('Should be in the drawer')).toBeTruthy();
    expect(screen.getByText('Rs 9,600.00')).toBeTruthy();
    type('How many of Rs 1,000.00', '9');
    type('How many of Rs 500.00', '1');
    type('How many of Rs 50.00', '1');
    type('How many of Rs 20.00', '1');
    type('How many of Rs 10.00', '1');
    expect(screen.getByText('Short Rs 20.00')).toBeTruthy();
  });
});

describe('ShiftReportSlip', () => {
  it('prints an admin’s copy with what should have been there, and over or short', () => {
    render(
      <ShiftReportSlip
        report={adminsReport}
        printedAt="2026-12-27T06:35:00.000Z"
      />,
    );
    expect(screen.getByLabelText('Shift report').textContent).toContain(
      'SHIFT REPORT',
    );
    expect(screen.getByText('Started').parentElement?.textContent).toBe(
      'Started : 2026-12-27 08:00:00',
    );
    expect(screen.getByText('Ended').parentElement?.textContent).toBe(
      'Ended : 2026-12-27 12:00:00',
    );
    expect(slipLines()).toEqual([
      'Bills | 7',
      'Sales | Rs.7,300.00',
      'Cash | Rs.4,800.00',
      'Card | Rs.1,500.00',
      'On credit | Rs.1,000.00',
      'Discounts given | Rs.150.00',
      'Voids (1) | Rs.500.00',
      'Refunds (0) | Rs.0.00',
      'To card | Rs.500.00',
      'Customers paid by card | Rs.400.00',
      '09:40 Out · Shop expense | −200.00',
      'Cash at the start | Rs.5,000.00',
      'Start check | Short Rs.50.00',
      '+ Cash on bills | Rs.4,800.00',
      '− Cash out | Rs.200.00',
      'Should be in the drawer | Rs.9,600.00',
      'Counted at the end | Rs.9,580.00',
      'SHORT | Rs.20.00',
      '1,000 x 9 | 9,000.00',
      '500 x 1 | 500.00',
      '50 x 1 | 50.00',
      '20 x 1 | 20.00',
      '10 x 1 | 10.00',
    ]);
    expect(screen.getByText('Tea for the staff · Nimal')).toBeTruthy();
    expect(screen.getByText('Note: Gave change from my purse')).toBeTruthy();
    expect(
      Array.from(document.querySelectorAll('.receipt__sign')).map(
        (line) => line.textContent,
      ),
    ).toEqual(['Cashier', 'Checked by']);
    expect(screen.getByText('Printed 2026-12-27 12:05:00')).toBeTruthy();
  });

  it('leaves the check off a cashier’s copy', () => {
    render(
      <ShiftReportSlip
        report={cashiersReport}
        printedAt="2026-12-27T06:35:00.000Z"
      />,
    );
    const lines = slipLines();
    expect(lines).toContain('Sales | Rs.7,300.00');
    expect(lines).toContain('Counted at the end | Rs.9,580.00');
    expect(lines).toContain('1,000 x 9 | 9,000.00');
    for (const line of lines)
      expect(line).not.toMatch(
        /^(Should be|SHORT|OVER|EXACT|Start check|\+ Cash on bills)/,
      );
  });

  it('says who ended it, and when the drawer was empty', () => {
    render(
      <ShiftReportSlip
        report={{
          ...cashiersReport,
          shift: {
            ...endedShift,
            closedBy: { id: 'u9', fullName: 'Admin' },
            counted: '0.00',
            closingCounts: {},
            note: null,
          },
          movements: [],
        }}
        printedAt="2026-12-27T06:35:00.000Z"
      />,
    );
    expect(screen.getByText('Ended by').parentElement?.textContent).toBe(
      'Ended by : Admin',
    );
    expect(screen.getByText('The drawer was empty.')).toBeTruthy();
    expect(screen.queryByText('Cash in and out')).toBeNull();
  });
});

describe('PrintShiftReportButton', () => {
  it('reads the report afresh and prints it', async () => {
    shiftReportAction.mockResolvedValue({ ok: true, data: adminsReport });
    render(<PrintShiftReportButton shiftId="s1" settings={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Print report' }));
    expect(shiftReportAction).toHaveBeenCalledWith('s1');
    expect(await screen.findByLabelText('Shift report')).toBeTruthy();
    expect(printSoon).toHaveBeenCalledTimes(1);

    // Once printed, the paper goes: another print does not print it too.
    act(() => printSoon.mock.calls[0][0]?.());
    expect(screen.queryByLabelText('Shift report')).toBeNull();
  });

  it('says why it could not', async () => {
    shiftReportAction.mockResolvedValue({
      ok: false,
      error: 'The shift report is ready once the shift has ended.',
    });
    render(<PrintShiftReportButton shiftId="s1" settings={null} />);
    fireEvent.click(screen.getByRole('button', { name: 'Print report' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The shift report is ready once the shift has ended.',
    );
    expect(printSoon).not.toHaveBeenCalled();
  });
});

async function showShift(
  shift: Shift,
  user: { id: string; permissions: Permission[] },
  ended?: string,
) {
  currentUser.mockResolvedValue({ ...user, shop });
  loadShift.mockResolvedValue(shift);
  render(
    await ShiftPage({
      params: Promise.resolve({ id: shift.id }),
      searchParams: Promise.resolve({ ended }),
    }),
  );
}

describe('ShiftPage', () => {
  it('shows an admin what should have been there, and both checks', async () => {
    await showShift(endedForAdmin, cashier('u9', ['cash:manage']), '1');
    expect(loadShift).toHaveBeenCalledWith('s1');
    expect(
      screen.getByText(
        'Shift ended. Short Rs 20.00: counted Rs 9,580.00, which stays in the drawer for the next shift.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Should be in the drawer')).toBeTruthy();
    expect(screen.getByText('Short Rs 20.00')).toBeTruthy();
    expect(screen.getByText('Start check')).toBeTruthy();
    expect(screen.getByText('Short Rs 50.00')).toBeTruthy();
    expect(screen.getByText('At the end')).toBeTruthy();
    expect(screen.getByText('Gave change from my purse')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'End shift' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Print report' })).toBeTruthy();
  });

  it('shows the cashier their counts, but not what should have been there', async () => {
    await showShift(endedShift, cashier('u1'), '1');
    expect(
      screen.getByText(
        'Shift ended. Counted Rs 9,580.00. Leave it all in the drawer: it is the next shift’s cash at the start.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText('Should be in the drawer')).toBeNull();
    expect(screen.queryByText('Start check')).toBeNull();
    expect(screen.queryByText('Difference')).toBeNull();
    expect(screen.getByText('Counted at the end')).toBeTruthy();
  });

  it('lets the cashier end their open shift from it', async () => {
    await showShift(openShift, cashier('u1'));
    expect(
      screen.getByRole('link', { name: 'End shift' }).getAttribute('href'),
    ).toBe('/shifts/s1/end');
    expect(screen.queryByText('At the end')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Print report' })).toBeNull();
  });
});

describe('drawer figures', () => {
  it('says how far a count was off', () => {
    expect(differenceText('0.00')).toBe('Exact');
    expect(differenceText('50.00')).toBe('Over Rs 50.00');
    expect(differenceText('-1200.00')).toBe('Short Rs 1,200.00');
  });

  it('shows amounts below zero with a minus', () => {
    expect(formatSigned('-120.00')).toBe('−Rs 120.00');
    expect(formatSigned('120.00')).toBe('Rs 120.00');
  });

  it('lists the notes and coins counted, largest first', () => {
    render(<CountsTable counts={{ '10': 5, '1000': 2 }} total="2050.00" />);
    const rows = screen.getAllByRole('row').map((row) => row.textContent);
    expect(rows).toEqual([
      'Note or coinHow manyAmount',
      'Rs 1,000.002Rs 2,000.00',
      'Rs 10.005Rs 50.00',
      'CountedRs 2,050.00',
    ]);
  });

  it('says when the drawer was empty', () => {
    render(<CountsTable counts={{}} total="0.00" />);
    expect(screen.getByText('The drawer was empty.')).toBeTruthy();
  });
});
