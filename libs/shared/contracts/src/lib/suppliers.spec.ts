import { resolvePermissions } from './rbac';
import {
  createGoodsReceiptRequestSchema,
  createSupplierRequestSchema,
  formatGrnNumber,
  GOODS_RECEIPT_MAX_LINES,
  goodsReceiptLineTotal,
  goodsReceiptTotal,
  parseGrnNumber,
} from './suppliers';

const PRODUCT = '7d3c1c4e-2f7a-4a4b-9a43-0c7a3c1d2e11';
const SUPPLIER = '1f0e6a9c-9d0b-4c7e-8a55-3f1b2c3d4e5f';
const REF = '9b2d5c3e-1a4f-4e6b-8c7d-2e3f4a5b6c7d';

const line = (overrides: Record<string, unknown> = {}) => ({
  productId: PRODUCT,
  quantity: '12',
  buyingPrice: '300',
  wholesalePrice: '320',
  retailPrice: '360',
  sellingPrice: '350',
  ...overrides,
});

const grn = (overrides: Record<string, unknown> = {}) => ({
  clientRef: REF,
  supplierId: SUPPLIER,
  receivedOn: '2026-12-20',
  lines: [line()],
  ...overrides,
});

describe('formatGrnNumber', () => {
  it('pads to six digits after GRN', () => {
    expect(formatGrnNumber(12)).toBe('GRN000012');
    expect(formatGrnNumber(1234567)).toBe('GRN1234567');
  });
});

describe('parseGrnNumber', () => {
  it('reads a GRN number however it is typed', () => {
    expect(parseGrnNumber('GRN000012')).toBe(12);
    expect(parseGrnNumber('grn12')).toBe(12);
    expect(parseGrnNumber(' 12 ')).toBe(12);
  });

  it('is null for anything that is not one', () => {
    expect(parseGrnNumber('INV-12')).toBeNull();
    expect(parseGrnNumber('GRN')).toBeNull();
    expect(parseGrnNumber('0')).toBeNull();
  });
});

describe('GRN totals', () => {
  it('is quantity × buying price, to the cent', () => {
    expect(goodsReceiptLineTotal({ quantity: '12', buyingPrice: '300' })).toBe(
      '3600.00',
    );
    // 1.5 kg at Rs 333.33 = 499.995, rounded half up.
    expect(
      goodsReceiptLineTotal({ quantity: '1.5', buyingPrice: '333.33' }),
    ).toBe('500.00');
  });

  it('adds the lines without floating point drift', () => {
    expect(
      goodsReceiptTotal([
        { quantity: '3', buyingPrice: '0.10' },
        { quantity: '3', buyingPrice: '0.20' },
      ]),
    ).toBe('0.90');
    expect(goodsReceiptTotal([])).toBe('0.00');
  });

  it('counts free items as nothing', () => {
    expect(
      goodsReceiptTotal([
        { quantity: '12', buyingPrice: '300' },
        { quantity: '1', buyingPrice: '0' },
      ]),
    ).toBe('3600.00');
  });
});

describe('createGoodsReceiptRequestSchema', () => {
  it('takes a delivery and normalises its amounts', () => {
    const parsed = createGoodsReceiptRequestSchema.parse(
      grn({ lines: [line({ buyingPrice: '1,250.5' })] }),
    );
    expect(parsed.lines[0]).toMatchObject({
      quantity: '12.000',
      buyingPrice: '1250.50',
      sellingPrice: '350.00',
    });
  });

  it('needs a supplier, a date and at least one item', () => {
    const result = createGoodsReceiptRequestSchema.safeParse(
      grn({ supplierId: '', receivedOn: '20/12/2026', lines: [] }),
    );
    expect(result.success).toBe(false);
    const paths = result.error?.issues.map((issue) => issue.path.join('.'));
    expect(paths).toEqual(
      expect.arrayContaining(['supplierId', 'receivedOn', 'lines']),
    );
  });

  it('points at the line and field that is wrong', () => {
    const result = createGoodsReceiptRequestSchema.safeParse(
      grn({
        lines: [
          line(),
          line({ quantity: '0', sellingPrice: '400' }),
          line({ expiryDate: '2026-01-01', manufacturedDate: '2026-06-01' }),
        ],
      }),
    );
    const errors = Object.fromEntries(
      (result.error?.issues ?? []).map((issue) => [
        issue.path.join('.'),
        issue.message,
      ]),
    );
    expect(errors['lines.1.quantity']).toBe(
      'Enter the quantity received above zero',
    );
    expect(errors['lines.1.sellingPrice']).toBe(
      'Our price cannot be more than the retail price (MRP)',
    );
    expect(errors['lines.2.expiryDate']).toBe(
      'Expiry date cannot be before the manufacture date',
    );
    expect(errors['lines.0.quantity']).toBeUndefined();
  });

  it(`takes at most ${GOODS_RECEIPT_MAX_LINES} items`, () => {
    const result = createGoodsReceiptRequestSchema.safeParse(
      grn({ lines: Array.from({ length: GOODS_RECEIPT_MAX_LINES + 1 }, line) }),
    );
    expect(result.success).toBe(false);
  });
});

describe('createSupplierRequestSchema', () => {
  it('owes nothing unless told otherwise', () => {
    expect(
      createSupplierRequestSchema.parse({ name: ' Lanka Foods ' }),
    ).toEqual({ name: 'Lanka Foods', openingBalance: '0.00' });
  });

  it('keeps what was already owed and tidies the phone number', () => {
    expect(
      createSupplierRequestSchema.parse({
        name: 'Lanka Foods',
        phone: '077 123 4567',
        openingBalance: '15,000',
      }),
    ).toMatchObject({ phone: '0771234567', openingBalance: '15000.00' });
  });

  it('needs a name', () => {
    expect(createSupplierRequestSchema.safeParse({ name: ' ' }).success).toBe(
      false,
    );
  });
});

describe('supplier permissions', () => {
  it('gives admins suppliers, and cashiers only when granted', () => {
    expect(resolvePermissions('admin')).toEqual(
      expect.arrayContaining(['suppliers:read', 'suppliers:manage']),
    );
    expect(resolvePermissions('cashier')).not.toContain('suppliers:read');
    expect(resolvePermissions('cashier', ['suppliers:read'])).toContain(
      'suppliers:read',
    );
  });
});
