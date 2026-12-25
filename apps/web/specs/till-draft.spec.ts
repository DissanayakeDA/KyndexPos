import type { SaleCatalogItem } from '@kyndex-pos/shared-contracts';
import {
  activeBill,
  canOpenBill,
  forgetTillDrafts,
  freshBills,
  loadOpenBills,
  MAX_OPEN_BILLS,
  openBill,
  type OpenBills,
  saveOpenBills,
  switchBill,
  type TillDraft,
  tillDraftKey,
  updateBill,
} from '../src/lib/till-draft';

const soap: SaleCatalogItem = {
  id: 'soap',
  name: 'Bath soap',
  barcode: '4790001',
  unit: 'pcs',
  stockQuantity: '14.000',
  batches: [
    {
      batchId: 'b1',
      number: 1,
      sellingPrice: '150.00',
      wholesalePrice: '140.00',
      retailPrice: '160.00',
      quantityOnHand: '14.000',
    },
  ],
} as SaleCatalogItem;

const draft: TillDraft = {
  clientRef: '0b6f1c2a-3b4d-4e5f-8a9b-0c1d2e3f4a5b',
  tier: 'wholesale',
  lines: [
    {
      key: 'k1',
      product: soap,
      unitPrice: '140.00',
      quantity: '3',
      discountText: '10%',
    },
  ],
  customer: null,
  roundOffText: '2',
  payment: { method: 'cash', cashReceived: '500', cardAmount: '', cashNow: '' },
  cardReference: '',
};

const key = tillDraftKey('user-1', 'shop-1');
const morning = new Date('2026-12-25T09:00:00+05:30');

/** Bill 1 with soap on it, then an empty Bill 2 on screen. */
function twoBills(now = morning): OpenBills {
  const first = updateBill(freshBills('a', now), 'a', draft, now);
  return openBill(first, 'b', now);
}

beforeEach(() => sessionStorage.clear());

describe('open bills', () => {
  it('puts a bill aside and opens the next, numbered', () => {
    const open = twoBills();
    expect(open.bills.map((bill) => bill.number)).toEqual([1, 2]);
    expect(open.activeId).toBe('b');
    expect(activeBill(open).draft).toBeNull();
  });

  it('opens a new bill only from one with items, and not too many', () => {
    const empty = freshBills('a');
    expect(canOpenBill(empty)).toBe(false);
    expect(openBill(empty, 'b')).toBe(empty);
    let open = updateBill(freshBills('a'), 'a', draft);
    for (let index = 1; index < MAX_OPEN_BILLS; index += 1) {
      open = openBill(open, `n${index}`);
      open = updateBill(open, `n${index}`, draft);
    }
    expect(open.bills).toHaveLength(MAX_OPEN_BILLS);
    expect(canOpenBill(open)).toBe(false);
  });

  it('closes an empty bill when switching away, and keeps one with items', () => {
    const back = switchBill(twoBills(), 'a');
    expect(back.bills.map((bill) => bill.id)).toEqual(['a']);
    expect(back.activeId).toBe('a');

    const both = updateBill(twoBills(), 'b', draft);
    expect(switchBill(both, 'a').bills).toHaveLength(2);
  });

  it('gives the lowest free number to a new bill', () => {
    let open = updateBill(twoBills(), 'b', draft);
    open = openBill(open, 'c');
    open = updateBill(open, 'c', draft);
    // Bill 1 is sold and cleared, then left: its number is free again.
    open = switchBill(open, 'a');
    open = updateBill(open, 'a', null);
    open = switchBill(open, 'c');
    open = openBill(open, 'd');
    expect(open.bills.map((bill) => [bill.id, bill.number])).toEqual([
      ['b', 2],
      ['c', 3],
      ['d', 1],
    ]);
  });

  it('ignores switching to a bill that is not open', () => {
    const open = twoBills();
    expect(switchBill(open, 'nope')).toBe(open);
  });
});

describe('kept bills', () => {
  it('keeps the open bills and gives them back', () => {
    const open = twoBills(new Date());
    saveOpenBills(key, open);
    expect(loadOpenBills(key, 'fresh')).toEqual(open);
  });

  it('keeps bills per user and shop', () => {
    saveOpenBills(key, twoBills(new Date()));
    for (const other of [
      tillDraftKey('user-2', 'shop-1'),
      tillDraftKey('user-1', 'shop-2'),
    ]) {
      const open = loadOpenBills(other, 'x');
      expect(open.activeId).toBe('x');
      expect(open.bills).toHaveLength(1);
    }
  });

  it('forgets them when nothing is on any bill', () => {
    saveOpenBills(key, twoBills(new Date()));
    saveOpenBills(key, updateBill(freshBills('a'), 'a', null));
    expect(sessionStorage.getItem(key)).toBeNull();
  });

  it('drops empty bills put aside', () => {
    // Bill 1 with items on screen, an empty Bill 2 behind it.
    const open = { ...twoBills(morning), activeId: 'a' };
    saveOpenBills(key, open);
    const kept = loadOpenBills(key, 'fresh', morning);
    expect(kept.bills.map((bill) => bill.id)).toEqual(['a']);
  });

  it('drops bills from an earlier shop day', () => {
    const yesterday = new Date('2026-12-24T18:00:00+05:30');
    let open = updateBill(freshBills('a', yesterday), 'a', draft, yesterday);
    open = openBill(open, 'b', morning);
    open = updateBill(open, 'b', draft, morning);
    saveOpenBills(key, open);

    const kept = loadOpenBills(
      key,
      'fresh',
      new Date('2026-12-25T23:30:00+05:30'),
    );
    expect(kept.bills.map((bill) => bill.id)).toEqual(['b']);
    expect(kept.activeId).toBe('b');

    expect(
      loadOpenBills(key, 'fresh', new Date('2026-12-26T08:00:00+05:30'))
        .activeId,
    ).toBe('fresh');
    expect(sessionStorage.getItem(key)).toBeNull();
  });

  it('ignores anything that does not read as bills', () => {
    sessionStorage.setItem(key, '{not json');
    expect(loadOpenBills(key, 'fresh').activeId).toBe('fresh');
    expect(sessionStorage.getItem(key)).toBeNull();

    sessionStorage.setItem(key, JSON.stringify({ ...draft, version: 1 }));
    expect(loadOpenBills(key, 'fresh').activeId).toBe('fresh');

    const broken = twoBills(new Date());
    sessionStorage.setItem(
      key,
      JSON.stringify({
        ...broken,
        version: 2,
        bills: [{ ...broken.bills[0], draft: { ...draft, lines: [{}] } }],
      }),
    );
    expect(loadOpenBills(key, 'fresh').activeId).toBe('fresh');
  });

  it('forgets every kept bill on sign-out, and nothing else', () => {
    saveOpenBills(key, twoBills(new Date()));
    saveOpenBills(tillDraftKey('user-2', 'shop-1'), twoBills(new Date()));
    sessionStorage.setItem('other', 'stays');
    forgetTillDrafts();
    expect(sessionStorage.length).toBe(1);
    expect(sessionStorage.getItem('other')).toBe('stays');
  });
});
