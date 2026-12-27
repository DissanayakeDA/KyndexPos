import {
  approvalPinSchema,
  approvalSchema,
  isWeakPin,
  setApprovalPinRequestSchema,
} from './approvals';
import { createSaleReturnRequestSchema } from './returns';

describe('isWeakPin', () => {
  it.each(['1111', '000000', '1234', '4321', '0123', '123456', '987654'])(
    'refuses %s',
    (pin) => {
      expect(isWeakPin(pin)).toBe(true);
    },
  );

  it.each(['1357', '2580', '482915', '1123', '9012'])('accepts %s', (pin) => {
    expect(isWeakPin(pin)).toBe(false);
  });
});

describe('approvalPinSchema', () => {
  it('takes 4 to 6 digits only', () => {
    expect(approvalPinSchema.safeParse('2580').success).toBe(true);
    expect(approvalPinSchema.safeParse('482915').success).toBe(true);
    expect(approvalPinSchema.safeParse('258').success).toBe(false);
    expect(approvalPinSchema.safeParse('4829150').success).toBe(false);
    expect(approvalPinSchema.safeParse('25a0').success).toBe(false);
    expect(approvalPinSchema.safeParse(' 2580').success).toBe(false);
  });

  it('says why an easy PIN is refused', () => {
    const result = approvalPinSchema.safeParse('1234');
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toMatch(/easy to guess/);
  });

  it('asks plainly for what is missing', () => {
    const result = setApprovalPinRequestSchema.safeParse({});
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      'Enter a PIN',
      'Enter your password',
    ]);
  });

  it('needs the password to set one', () => {
    expect(setApprovalPinRequestSchema.safeParse({ pin: '2580' }).success).toBe(
      false,
    );
    expect(
      setApprovalPinRequestSchema.safeParse({
        pin: '2580',
        currentPassword: 'secret',
      }).success,
    ).toBe(true);
  });
});

describe('approvalSchema', () => {
  const approverId = '6f1c2a34-5b6d-4e7f-8a9b-0c1d2e3f4a5b';

  it('checks the format only, so an old easy PIN can still approve', () => {
    expect(approvalSchema.safeParse({ approverId, pin: '1234' }).success).toBe(
      true,
    );
    expect(approvalSchema.safeParse({ approverId, pin: '12' }).success).toBe(
      false,
    );
    expect(
      approvalSchema.safeParse({ approverId: 'nobody', pin: '2580' }).success,
    ).toBe(false);
  });

  it('is optional on a return', () => {
    const base = {
      clientRef: '0b6f1c2a-3b4d-4e5f-8a9b-0c1d2e3f4a5b',
      kind: 'refund',
      reason: 'Wrong size',
      items: [
        {
          saleItemId: '1c2a3b4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
          quantity: '1',
        },
      ],
      expectedAmount: '100.00',
    };
    expect(createSaleReturnRequestSchema.safeParse(base).success).toBe(true);
    const approved = createSaleReturnRequestSchema.safeParse({
      ...base,
      approval: { approverId, pin: '2580' },
    });
    expect(approved.success).toBe(true);
    expect(approved.data?.approval?.approverId).toBe(approverId);
  });
});
