import {
  emptyPayment,
  isPaymentDraft,
  paidAmount,
  paymentRequest,
} from '../src/lib/supplier-payment';

describe('paidAmount', () => {
  it('is nothing on credit', () => {
    expect(paidAmount(emptyPayment(), '3600.00')).toBeNull();
  });

  it('is the whole amount due, or what was typed', () => {
    expect(paidAmount(emptyPayment('cash'), '3600')).toBe('3600.00');
    expect(
      paidAmount(
        { ...emptyPayment('cash'), full: false, amount: '1000.5' },
        '3600',
      ),
    ).toBe('1000.50');
  });

  it('is unknown while the amount typed is not a number', () => {
    expect(
      paidAmount({ ...emptyPayment('cash'), full: false, amount: '1,0' }, '1'),
    ).toBeNull();
  });
});

describe('paymentRequest', () => {
  it('sends a bank transfer with its reference, when there is one', () => {
    expect(
      paymentRequest(
        { ...emptyPayment('bank_transfer'), reference: ' TRX-9 ' },
        '200',
      ),
    ).toEqual({
      method: 'bank_transfer',
      amount: '200.00',
      reference: 'TRX-9',
    });
    expect(paymentRequest(emptyPayment('bank_transfer'), '200')).toEqual({
      method: 'bank_transfer',
      amount: '200.00',
      reference: undefined,
    });
  });
});

describe('isPaymentDraft', () => {
  it('accepts a payment being entered, and nothing else', () => {
    expect(isPaymentDraft(emptyPayment('cheque'))).toBe(true);
    expect(isPaymentDraft({ ...emptyPayment(), method: 'card' })).toBe(false);
    expect(isPaymentDraft(null)).toBe(false);
  });
});
