import { chequeDateProblem } from './cheques';
import { resolvePermissions } from './rbac';
import {
  createGoodsReceiptRequestSchema,
  recordSupplierPaymentRequestSchema,
  supplierPaymentSchema,
} from './suppliers';

const REF = '9b2d5c3e-1a4f-4e6b-8c7d-2e3f4a5b6c7d';

/** A GRN of 12 × Rs 300 = Rs 3,600.00, received on 20 Dec 2026. */
const grn = (payment: unknown) => ({
  clientRef: REF,
  supplierId: '1f0e6a9c-9d0b-4c7e-8a55-3f1b2c3d4e5f',
  receivedOn: '2026-12-20',
  lines: [
    {
      productId: '7d3c1c4e-2f7a-4a4b-9a43-0c7a3c1d2e11',
      quantity: '12',
      buyingPrice: '300',
      wholesalePrice: '320',
      retailPrice: '360',
      sellingPrice: '350',
    },
  ],
  payment,
});

const cheque = (overrides: Record<string, unknown> = {}) => ({
  method: 'cheque',
  amount: '3600',
  cheque: {
    number: '004512',
    bank: 'Bank of Ceylon',
    chequeDate: '2027-01-15',
    ...overrides,
  },
});

/** Field path → first message, like the forms show them. */
function errors(result: {
  success: boolean;
  error?: { issues: { path: PropertyKey[]; message: string }[] };
}): Record<string, string> {
  const found: Record<string, string> = {};
  for (const issue of result.error?.issues ?? [])
    found[issue.path.join('.')] ??= issue.message;
  return found;
}

describe('supplierPaymentSchema', () => {
  it('takes cash, a bank transfer with its reference, or a cheque', () => {
    expect(
      supplierPaymentSchema.parse({ method: 'cash', amount: '1500' }),
    ).toEqual({ method: 'cash', amount: '1500.00' });
    expect(
      supplierPaymentSchema.parse({
        method: 'bank_transfer',
        amount: '1500.5',
        reference: ' TRX-881 ',
      }),
    ).toEqual({
      method: 'bank_transfer',
      amount: '1500.50',
      reference: 'TRX-881',
    });
    expect(supplierPaymentSchema.parse(cheque()).method).toBe('cheque');
  });

  it('asks how it was paid', () => {
    const result = supplierPaymentSchema.safeParse({ amount: '100' });
    expect(Object.values(errors(result))).toContain(
      'Choose how the supplier was paid',
    );
  });

  it('needs an amount above zero', () => {
    expect(
      errors(supplierPaymentSchema.safeParse({ method: 'cash', amount: '0' })),
    ).toEqual({ amount: 'Enter the amount paid above zero' });
  });

  it('needs the cheque’s number, bank and date', () => {
    expect(
      errors(
        supplierPaymentSchema.safeParse({
          method: 'cheque',
          amount: '100',
          cheque: { number: '45-12', bank: ' ', chequeDate: '' },
        }),
      ),
    ).toEqual({
      'cheque.number': 'Enter the cheque number in digits only',
      'cheque.bank': 'Enter the bank',
      'cheque.chequeDate': 'Enter the cheque date as a date',
    });
  });
});

describe('paying with a GRN', () => {
  it('is optional: without a payment the whole total is owed', () => {
    expect(
      createGoodsReceiptRequestSchema.safeParse(grn(undefined)).success,
    ).toBe(true);
  });

  it('takes the full total or part of it', () => {
    expect(
      createGoodsReceiptRequestSchema.safeParse(
        grn({ method: 'cash', amount: '3600' }),
      ).success,
    ).toBe(true);
    expect(
      createGoodsReceiptRequestSchema.safeParse(
        grn({ method: 'cash', amount: '1000' }),
      ).success,
    ).toBe(true);
  });

  it('cannot pay more than the GRN’s total', () => {
    expect(
      errors(
        createGoodsReceiptRequestSchema.safeParse(
          grn({ method: 'cash', amount: '3600.01' }),
        ),
      ),
    ).toEqual({
      'payment.amount':
        'The amount paid cannot be more than this GRN’s total. Pay older amounts from the supplier’s account.',
    });
  });

  it('takes a post-dated cheque, but not one dated over a year ahead', () => {
    expect(
      createGoodsReceiptRequestSchema.safeParse(grn(cheque())).success,
    ).toBe(true);
    expect(
      errors(
        createGoodsReceiptRequestSchema.safeParse(
          grn(cheque({ chequeDate: '2028-01-15' })),
        ),
      ),
    ).toEqual({
      'payment.cheque.chequeDate':
        'Check the cheque date: it is more than a year ahead',
    });
  });
});

describe('chequeDateProblem', () => {
  it('accepts dates from 6 months before to a year after the day given', () => {
    expect(chequeDateProblem('2026-06-20', '2026-12-20')).toBeNull();
    expect(chequeDateProblem('2027-12-20', '2026-12-20')).toBeNull();
  });

  it('refuses a cheque too old for the bank, or too far ahead', () => {
    expect(chequeDateProblem('2026-06-19', '2026-12-20')).toMatch(
      /more than 6 months before/,
    );
    expect(chequeDateProblem('2027-12-21', '2026-12-20')).toMatch(
      /more than a year ahead/,
    );
  });
});

describe('recordSupplierPaymentRequestSchema', () => {
  it('pays on account, with an optional note', () => {
    expect(
      recordSupplierPaymentRequestSchema.parse({
        clientRef: REF,
        payment: { method: 'cash', amount: '2000' },
        note: ' Balance of December ',
      }),
    ).toEqual({
      clientRef: REF,
      payment: { method: 'cash', amount: '2000.00' },
      note: 'Balance of December',
    });
  });
});

describe('paying suppliers permission', () => {
  it('is for admins, and cashiers only when granted', () => {
    expect(resolvePermissions('admin')).toContain('suppliers:pay');
    expect(resolvePermissions('cashier')).not.toContain('suppliers:pay');
    expect(resolvePermissions('cashier', ['suppliers:pay'])).toContain(
      'suppliers:pay',
    );
  });
});
