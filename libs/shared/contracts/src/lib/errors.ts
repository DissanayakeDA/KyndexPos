/** Machine-readable error codes in API error responses (`{ statusCode, error, message, code }`). */
export const API_ERROR_CODES = [
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'TOO_MANY_REQUESTS',
  'AUTH_INVALID_CREDENTIALS',
  'AUTH_ACCOUNT_DISABLED',
  'AUTH_SHOP_SUSPENDED',
  'AUTH_NOT_PROVISIONED',
  'AUTH_PASSWORD_RESET_REQUIRED',
  'AUTH_INVALID_PASSWORD',
  'AUTH_INVALID_CODE',
  'AUTH_CODE_EXPIRED',
  'AUTH_SESSION_EXPIRED',
  'AUTH_TOKEN_INVALID',
  'USER_EMAIL_TAKEN',
  'USER_USERNAME_TAKEN',
  'SHOP_SLUG_TAKEN',
  'PRODUCT_BARCODE_TAKEN',
  'CATEGORY_NAME_TAKEN',
  'CATEGORY_IN_USE',
  'CUSTOMER_PHONE_TAKEN',
  'SUPPLIER_NAME_TAKEN',
  'SUPPLIER_INVOICE_TAKEN',
  'CHEQUE_NUMBER_TAKEN',
  'DRAWER_CHANGED',
  'SHIFT_REQUIRED',
  'OTHER_SHIFT_OPEN',
  'SHIFT_ALREADY_OPEN',
  'SHIFT_ENDED',
  'SHIFT_NOT_ENDED',
  'INSUFFICIENT_STOCK',
  'APPROVAL_REQUIRED',
  'APPROVAL_PIN_WRONG',
  'APPROVAL_PIN_LOCKED',
  'IDENTITY_PROVIDER_ERROR',
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export interface ApiErrorBody {
  statusCode: number;
  error: string;
  message: string;
  code?: ApiErrorCode;
  details?: unknown;
}

export function isApiErrorBody(value: unknown): value is ApiErrorBody {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as ApiErrorBody).statusCode === 'number' &&
    typeof (value as ApiErrorBody).message === 'string'
  );
}
