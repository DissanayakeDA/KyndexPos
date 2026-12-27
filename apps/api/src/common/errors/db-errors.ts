import { HttpStatus } from '@nestjs/common';
import type { ApiErrorCode } from '@kyndex-pos/shared-contracts';
import { ApiError } from './api-error';

interface PgError {
  code?: string;
  constraint?: string;
}

function pgErrorOf(error: unknown): PgError | null {
  // Drizzle wraps driver errors in DrizzleQueryError, with the pg error as `cause`.
  let current: unknown = error;
  for (let depth = 0; current && depth < 3; depth++) {
    if (
      typeof (current as PgError).code === 'string' &&
      (current as PgError).code?.length === 5
    ) {
      return current as PgError;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}

/** A conflict tied to one field, so forms can show it next to that field. */
function fieldConflict(
  code: ApiErrorCode,
  path: string,
  message: string,
): ApiError {
  return new ApiError(HttpStatus.CONFLICT, code, message, [{ path, message }]);
}

const shiftStartedMeanwhile = () =>
  ApiError.conflict(
    'SHIFT_ALREADY_OPEN',
    'A shift was started on this drawer just now. Reload the page to see it.',
  );

const UNIQUE_CONSTRAINT_ERRORS: Record<string, () => ApiError> = {
  cash_shifts_shop_open_key: shiftStartedMeanwhile,
  cash_shifts_previous_key: shiftStartedMeanwhile,
  cash_shifts_shop_first_key: shiftStartedMeanwhile,
  users_email_key: () =>
    ApiError.conflict(
      'USER_EMAIL_TAKEN',
      'An account with this email already exists',
    ),
  users_username_key: () =>
    ApiError.conflict('USER_USERNAME_TAKEN', 'This username is already taken'),
  shops_slug_key: () =>
    ApiError.conflict('SHOP_SLUG_TAKEN', 'This shop code is already taken'),
  products_shop_barcode_key: () =>
    fieldConflict(
      'PRODUCT_BARCODE_TAKEN',
      'barcode',
      'Another product in this shop already has this barcode',
    ),
  customers_shop_phone_key: () =>
    fieldConflict(
      'CUSTOMER_PHONE_TAKEN',
      'phone',
      'Another customer in this shop already has this phone number',
    ),
  suppliers_shop_name_key: () =>
    fieldConflict(
      'SUPPLIER_NAME_TAKEN',
      'name',
      'This shop already has a supplier with this name',
    ),
  goods_receipts_supplier_invoice_key: () =>
    fieldConflict(
      'SUPPLIER_INVOICE_TAKEN',
      'supplierInvoiceNo',
      'This invoice from the supplier is already entered',
    ),
  cheques_issued_number_key: () =>
    fieldConflict(
      'CHEQUE_NUMBER_TAKEN',
      'payment.cheque.number',
      'A cheque with this number from this bank is already entered',
    ),
  product_categories_shop_name_key: () =>
    fieldConflict(
      'CATEGORY_NAME_TAKEN',
      'name',
      'This shop already has a category with this name',
    ),
};

/** A rule broken by data the request would write, tied to one field. */
function fieldInvalid(path: string, message: string): ApiError {
  return ApiError.badRequest('VALIDATION_FAILED', message, [{ path, message }]);
}

const CHECK_CONSTRAINT_ERRORS: Record<string, () => ApiError> = {
  // A product edit applied to the stock on hand can meet a batch with other prices.
  stock_batches_selling_price_within_mrp: () =>
    fieldInvalid(
      'sellingPrice',
      'Our price would be more than the retail price (MRP) of stock on hand. Change the MRP too, or apply the prices to new stock only.',
    ),
  stock_batches_quantity_on_hand_not_negative: () =>
    fieldInvalid('quantity', 'There is not enough stock in this batch'),
  customers_balance_not_negative: () =>
    fieldInvalid('amount', 'The customer would owe less than nothing'),
};

/** Maps known Postgres constraint violations to API errors. Anything else is returned unchanged. */
export function mapDatabaseError(error: unknown): unknown {
  const pg = pgErrorOf(error);
  if (
    pg?.code === '23505' &&
    pg.constraint &&
    UNIQUE_CONSTRAINT_ERRORS[pg.constraint]
  ) {
    return UNIQUE_CONSTRAINT_ERRORS[pg.constraint]();
  }
  if (
    pg?.code === '23514' &&
    pg.constraint &&
    CHECK_CONSTRAINT_ERRORS[pg.constraint]
  ) {
    return CHECK_CONSTRAINT_ERRORS[pg.constraint]();
  }
  return error;
}
