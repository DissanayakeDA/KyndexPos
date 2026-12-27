import {
  type CreateGoodsReceiptInput,
  fromCents,
  multiplyCents,
  type ProductSummary,
  type ProductUnit,
  toCents,
} from '@kyndex-pos/shared-contracts';
import {
  emptyPayment,
  isPaymentDraft,
  type PaymentDraft,
  paymentRequest,
} from './supplier-payment';

/*
 * A GRN being entered. It is kept in the tab's session storage, so leaving the
 * page or reloading it does not lose a half-entered delivery.
 */

export interface GrnLine {
  /** Made by the form, to tell lines of the same product apart. */
  key: string;
  productId: string;
  name: string;
  unit: ProductUnit;
  barcode: string | null;
  quantity: string;
  buyingPrice: string;
  wholesalePrice: string;
  retailPrice: string;
  sellingPrice: string;
  expiryDate: string;
}

export interface GrnDraft {
  /** Sent with the GRN, so saving it twice saves it once. */
  clientRef: string;
  supplierId: string;
  supplierInvoiceNo: string;
  receivedOn: string;
  note: string;
  lines: GrnLine[];
  /** Paid when the goods came. "On credit" adds the whole total to what is owed. */
  payment: PaymentDraft;
}

const PREFIX = 'kyndex:grn-draft:';

export function grnDraftKey(userId: string, shopId: string): string {
  return `${PREFIX}${userId}:${shopId}`;
}

export function emptyGrnDraft(
  clientRef: string,
  supplierId: string,
  receivedOn: string,
): GrnDraft {
  return {
    clientRef,
    supplierId,
    supplierInvoiceNo: '',
    receivedOn,
    note: '',
    lines: [],
    payment: emptyPayment(),
  };
}

/** "1250.00" → "1250"; "12.50" → "12.5". Empty when unknown. */
function plainAmount(value: string | null): string {
  return value === null ? '' : String(Number(value));
}

/**
 * A new line for the product, with its current prices. The buying price is
 * empty for people who may not see costs: they type it from the invoice.
 */
export function lineFromProduct(
  product: Pick<
    ProductSummary,
    | 'id'
    | 'name'
    | 'unit'
    | 'barcode'
    | 'buyingPrice'
    | 'wholesalePrice'
    | 'retailPrice'
    | 'sellingPrice'
  >,
  key: string,
): GrnLine {
  return {
    key,
    productId: product.id,
    name: product.name,
    unit: product.unit,
    barcode: product.barcode,
    quantity: '',
    buyingPrice: plainAmount(product.buyingPrice),
    wholesalePrice: plainAmount(product.wholesalePrice),
    retailPrice: plainAmount(product.retailPrice),
    sellingPrice: plainAmount(product.sellingPrice),
    expiryDate: '',
  };
}

const optional = (value: string): string | undefined =>
  value.trim() === '' ? undefined : value.trim();

/** The draft as the API takes it. Empty optional fields are left out. */
export function grnRequest(draft: GrnDraft): CreateGoodsReceiptInput {
  return {
    clientRef: draft.clientRef,
    supplierId: draft.supplierId,
    supplierInvoiceNo: optional(draft.supplierInvoiceNo),
    receivedOn: draft.receivedOn,
    note: optional(draft.note),
    lines: draft.lines.map((line) => ({
      productId: line.productId,
      quantity: line.quantity,
      buyingPrice: line.buyingPrice,
      wholesalePrice: line.wholesalePrice,
      retailPrice: line.retailPrice,
      sellingPrice: line.sellingPrice,
      expiryDate: optional(line.expiryDate),
    })),
    payment: paymentRequest(draft.payment, draftTotal(draft.lines)),
  };
}

const QUANTITY = /^\d{1,11}(\.\d{1,3})?$/;
const AMOUNT = /^\d{1,12}(\.\d{1,2})?$/;

/** quantity × buying price, or null while either is not a number yet. */
export function lineAmount(
  line: Pick<GrnLine, 'quantity' | 'buyingPrice'>,
): string | null {
  const quantity = line.quantity.trim().replace(/,/g, '');
  const price = line.buyingPrice.trim().replace(/,/g, '');
  if (!QUANTITY.test(quantity) || !AMOUNT.test(price)) return null;
  return fromCents(multiplyCents(quantity, price));
}

/** The total of the lines whose amount is known so far. */
export function draftTotal(
  lines: readonly Pick<GrnLine, 'quantity' | 'buyingPrice'>[],
): string {
  return fromCents(
    lines.reduce((sum, line) => {
      const amount = lineAmount(line);
      return amount === null ? sum : sum + toCents(amount);
    }, 0),
  );
}

/** A saved draft. Drafts saved before payments were added have none. */
function isDraft(value: unknown): value is Omit<GrnDraft, 'payment'> & {
  payment?: unknown;
} {
  if (typeof value !== 'object' || value === null) return false;
  const draft = value as Partial<GrnDraft>;
  return (
    typeof draft.clientRef === 'string' &&
    typeof draft.supplierId === 'string' &&
    typeof draft.supplierInvoiceNo === 'string' &&
    typeof draft.receivedOn === 'string' &&
    typeof draft.note === 'string' &&
    Array.isArray(draft.lines) &&
    draft.lines.every(
      (line: Partial<GrnLine>) =>
        typeof line === 'object' &&
        line !== null &&
        typeof line.key === 'string' &&
        typeof line.productId === 'string' &&
        typeof line.name === 'string' &&
        typeof line.quantity === 'string' &&
        typeof line.buyingPrice === 'string' &&
        typeof line.wholesalePrice === 'string' &&
        typeof line.retailPrice === 'string' &&
        typeof line.sellingPrice === 'string' &&
        typeof line.expiryDate === 'string',
    )
  );
}

/** The saved draft, or null when there is none (or it cannot be read). */
export function loadGrnDraft(storage: Storage, key: string): GrnDraft | null {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!isDraft(value)) return null;
    return {
      ...value,
      payment: isPaymentDraft(value.payment) ? value.payment : emptyPayment(),
    };
  } catch {
    return null;
  }
}

/** Nothing typed yet that would be lost. */
export function isEmptyDraft(draft: GrnDraft): boolean {
  return (
    draft.lines.length === 0 &&
    draft.supplierInvoiceNo.trim() === '' &&
    draft.note.trim() === ''
  );
}

export function saveGrnDraft(
  storage: Storage,
  key: string,
  draft: GrnDraft,
): void {
  try {
    if (isEmptyDraft(draft)) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify(draft));
  } catch {
    // Storage full or blocked: the draft lives only while the page is open.
  }
}

/** Forgets every GRN being entered in this tab. On sign-out. */
export function forgetGrnDrafts(storage: Storage): void {
  const keys = Array.from({ length: storage.length }, (_, index) =>
    storage.key(index),
  ).filter((key): key is string => key?.startsWith(PREFIX) ?? false);
  for (const key of keys) storage.removeItem(key);
}
