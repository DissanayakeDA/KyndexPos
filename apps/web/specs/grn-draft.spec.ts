import {
  draftTotal,
  emptyGrnDraft,
  forgetGrnDrafts,
  type GrnDraft,
  grnDraftKey,
  grnRequest,
  isEmptyDraft,
  lineAmount,
  lineFromProduct,
  loadGrnDraft,
  saveGrnDraft,
} from '../src/lib/grn-draft';

const rice = {
  id: 'rice',
  name: 'Samba rice 5kg',
  unit: 'pcs' as const,
  barcode: '4790010',
  buyingPrice: '1250.00',
  wholesalePrice: '1300.00',
  retailPrice: '1450.00',
  sellingPrice: '1400.50',
};

function draftWith(lines: GrnDraft['lines']): GrnDraft {
  return { ...emptyGrnDraft('ref-1', 'supplier-1', '2026-12-20'), lines };
}

describe('lineFromProduct', () => {
  it('starts with the product’s current prices and no quantity', () => {
    expect(lineFromProduct(rice, 'k1')).toEqual({
      key: 'k1',
      productId: 'rice',
      name: 'Samba rice 5kg',
      unit: 'pcs',
      barcode: '4790010',
      quantity: '',
      buyingPrice: '1250',
      wholesalePrice: '1300',
      retailPrice: '1450',
      sellingPrice: '1400.5',
      expiryDate: '',
    });
  });

  it('leaves the buying price to type when the cost is hidden', () => {
    expect(
      lineFromProduct({ ...rice, buyingPrice: null }, 'k1').buyingPrice,
    ).toBe('');
  });
});

describe('lineAmount and draftTotal', () => {
  it('works out each line once quantity and price are numbers', () => {
    expect(lineAmount({ quantity: '12', buyingPrice: '1,250.50' })).toBe(
      '15006.00',
    );
    expect(lineAmount({ quantity: '', buyingPrice: '1250' })).toBeNull();
    expect(lineAmount({ quantity: '2', buyingPrice: 'abc' })).toBeNull();
  });

  it('totals the lines it can, to the cent', () => {
    expect(
      draftTotal([
        { quantity: '3', buyingPrice: '0.10' },
        { quantity: '3', buyingPrice: '0.20' },
        { quantity: '', buyingPrice: '99' },
      ]),
    ).toBe('0.90');
  });
});

describe('grnRequest', () => {
  it('leaves out optional fields left empty', () => {
    const draft = draftWith([
      { ...lineFromProduct(rice, 'k1'), quantity: '10' },
    ]);
    const request = grnRequest({ ...draft, supplierInvoiceNo: '  ' });
    expect(request).toEqual({
      clientRef: 'ref-1',
      supplierId: 'supplier-1',
      supplierInvoiceNo: undefined,
      receivedOn: '2026-12-20',
      note: undefined,
      lines: [
        {
          productId: 'rice',
          quantity: '10',
          buyingPrice: '1250',
          wholesalePrice: '1300',
          retailPrice: '1450',
          sellingPrice: '1400.5',
          expiryDate: undefined,
        },
      ],
    });
  });

  it('sends nothing paid for a GRN on credit', () => {
    const draft = draftWith([
      { ...lineFromProduct(rice, 'k1'), quantity: '10' },
    ]);
    expect(grnRequest(draft).payment).toBeUndefined();
  });

  it('pays the whole total, which follows the lines', () => {
    const draft = draftWith([
      { ...lineFromProduct(rice, 'k1'), quantity: '10' },
    ]);
    expect(
      grnRequest({ ...draft, payment: { ...draft.payment, method: 'cash' } })
        .payment,
    ).toEqual({ method: 'cash', amount: '12500.00' });
  });

  it('sends part of it by cheque, with the cheque’s details', () => {
    const draft = draftWith([
      { ...lineFromProduct(rice, 'k1'), quantity: '10' },
    ]);
    const payment = {
      ...draft.payment,
      method: 'cheque' as const,
      full: false,
      amount: ' 5000 ',
      chequeNumber: ' 004512 ',
      chequeBank: ' Bank of Ceylon ',
      chequeDate: '2027-01-15',
    };
    expect(grnRequest({ ...draft, payment }).payment).toEqual({
      method: 'cheque',
      amount: '5000',
      cheque: {
        number: '004512',
        bank: 'Bank of Ceylon',
        chequeDate: '2027-01-15',
      },
    });
  });
});

describe('keeping the draft', () => {
  const key = grnDraftKey('user-1', 'shop-1');

  beforeEach(() => sessionStorage.clear());

  it('keeps a draft with items, and reads it back', () => {
    const draft = draftWith([lineFromProduct(rice, 'k1')]);
    saveGrnDraft(sessionStorage, key, draft);
    expect(loadGrnDraft(sessionStorage, key)).toEqual(draft);
  });

  it('keeps nothing for an empty draft', () => {
    sessionStorage.setItem(key, 'old');
    const draft = draftWith([]);
    expect(isEmptyDraft(draft)).toBe(true);
    saveGrnDraft(sessionStorage, key, draft);
    expect(sessionStorage.getItem(key)).toBeNull();
  });

  it('reads a draft saved before payments as on credit', () => {
    const older: Record<string, unknown> = {
      ...draftWith([lineFromProduct(rice, 'k1')]),
    };
    delete older['payment'];
    sessionStorage.setItem(key, JSON.stringify(older));
    expect(loadGrnDraft(sessionStorage, key)?.payment.method).toBe('credit');
  });

  it('ignores a draft it cannot read', () => {
    sessionStorage.setItem(key, '{not json');
    expect(loadGrnDraft(sessionStorage, key)).toBeNull();
    sessionStorage.setItem(key, JSON.stringify({ lines: 'nope' }));
    expect(loadGrnDraft(sessionStorage, key)).toBeNull();
  });

  it('forgets every GRN draft on sign-out, and nothing else', () => {
    saveGrnDraft(sessionStorage, key, draftWith([lineFromProduct(rice, 'k1')]));
    sessionStorage.setItem('kyndex:till-draft:user-1:shop-1', 'bill');
    forgetGrnDrafts(sessionStorage);
    expect(sessionStorage.getItem(key)).toBeNull();
    expect(sessionStorage.getItem('kyndex:till-draft:user-1:shop-1')).toBe(
      'bill',
    );
  });
});
