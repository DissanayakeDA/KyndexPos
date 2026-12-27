import {
  CASH_MOVEMENT_REASONS,
  CASH_MOVEMENT_TYPES,
  CASH_REASON_HINTS,
  CASH_REASONS_BY_TYPE,
  listCashMovementsQuerySchema,
  reasonFits,
  recordCashMovementRequestSchema,
} from './cash';
import { ASSIGNABLE_PERMISSIONS, resolvePermissions } from './rbac';

const REF = '9b2d5c3e-1a4f-4e6b-8c7d-2e3f4a5b6c7d';
const ADMIN = '1f0e6a9c-9d0b-4c7e-8a55-3f1b2c3d4e5f';

const movement = (overrides: Record<string, unknown> = {}) => ({
  clientRef: REF,
  type: 'out',
  reason: 'expense',
  amount: '900',
  note: 'Lunch for 3 staff',
  ...overrides,
});

/** Field path → first message, like the forms show them. */
function errors(input: unknown): Record<string, string> {
  const result = recordCashMovementRequestSchema.safeParse(input);
  if (result.success) return {};
  const found: Record<string, string> = {};
  for (const issue of result.error.issues)
    found[issue.path.join('.')] ??= issue.message;
  return found;
}

describe('recordCashMovementRequestSchema', () => {
  it('takes cash out for a shop expense, as an amount with cents', () => {
    expect(recordCashMovementRequestSchema.parse(movement())).toEqual({
      clientRef: REF,
      type: 'out',
      reason: 'expense',
      amount: '900.00',
      note: 'Lunch for 3 staff',
    });
  });

  it('puts in change for the float, and trims the note', () => {
    expect(
      recordCashMovementRequestSchema.parse(
        movement({ type: 'in', reason: 'float', note: '  Change  ' }),
      ),
    ).toMatchObject({ type: 'in', reason: 'float', note: 'Change' });
  });

  it('keeps an admin’s approval', () => {
    expect(
      recordCashMovementRequestSchema.parse(
        movement({ approval: { approverId: ADMIN, pin: '2580' } }),
      ).approval,
    ).toEqual({ approverId: ADMIN, pin: '2580' });
  });

  it('refuses a reason that does not fit the way the cash went', () => {
    expect(errors(movement({ type: 'in', reason: 'expense' }))).toEqual({
      reason: 'Choose a reason for cash in',
    });
    expect(errors(movement({ type: 'out', reason: 'float' }))).toEqual({
      reason: 'Choose a reason for cash out',
    });
  });

  it('needs an amount above zero', () => {
    expect(errors(movement({ amount: '0' }))).toEqual({
      amount: 'Enter the amount above zero',
    });
    expect(errors(movement({ amount: 'abc' })).amount).toMatch(
      /^Enter the amount as an amount/,
    );
  });

  it('needs to say what it was for', () => {
    expect(errors(movement({ note: ' x ' }))).toEqual({
      note: 'Say what it was for, in a few words',
    });
    expect(errors(movement({ note: 'x'.repeat(201) }))).toEqual({
      note: 'Note must be at most 200 characters',
    });
  });

  it('needs the way and the reason', () => {
    expect(errors(movement({ type: 'sideways' })).type).toBe(
      'Choose cash in or cash out',
    );
    expect(errors(movement({ reason: undefined })).reason).toBe(
      'Choose the reason',
    );
  });

  it('checks the approval PIN’s shape', () => {
    expect(
      errors(movement({ approval: { approverId: ADMIN, pin: '12' } })),
    ).toEqual({ 'approval.pin': 'Enter the admin’s 4 to 6 digit PIN' });
  });
});

describe('cash reasons', () => {
  it('fit one way or both', () => {
    expect(reasonFits('in', 'float')).toBe(true);
    expect(reasonFits('out', 'float')).toBe(false);
    expect(reasonFits('out', 'bank_deposit')).toBe(true);
    expect(reasonFits('in', 'bank_deposit')).toBe(false);
    expect(reasonFits('in', 'owner')).toBe(true);
    expect(reasonFits('out', 'owner')).toBe(true);
  });

  it('are each used at least one way, with a hint where they are offered', () => {
    for (const reason of CASH_MOVEMENT_REASONS)
      expect(CASH_MOVEMENT_TYPES.some((type) => reasonFits(type, reason))).toBe(
        true,
      );
    for (const type of CASH_MOVEMENT_TYPES)
      for (const reason of CASH_REASONS_BY_TYPE[type])
        expect(CASH_REASON_HINTS[type][reason]).toBeTruthy();
  });
});

describe('listCashMovementsQuerySchema', () => {
  it('reads dates and filters from the address', () => {
    expect(
      listCashMovementsQuerySchema.parse({
        from: '2026-12-01',
        to: '2026-12-27',
        type: 'out',
        reason: 'expense',
        page: '2',
      }),
    ).toEqual({
      from: '2026-12-01',
      to: '2026-12-27',
      type: 'out',
      reason: 'expense',
      page: 2,
      pageSize: 25,
    });
  });
});

describe('cash:manage', () => {
  it('lets admins move cash on their own', () => {
    expect(resolvePermissions('admin')).toContain('cash:manage');
  });

  it('is not a cashier’s unless an admin gives it', () => {
    expect(resolvePermissions('cashier')).not.toContain('cash:manage');
    expect(ASSIGNABLE_PERMISSIONS.cashier).toContain('cash:manage');
    expect(resolvePermissions('cashier', ['cash:manage'])).toContain(
      'cash:manage',
    );
  });
});
