import { pgEnum } from 'drizzle-orm/pg-core';
import {
  AUDIT_OUTCOMES,
  CASH_MOVEMENT_REASONS,
  CASH_MOVEMENT_TYPES,
  CHEQUE_DIRECTIONS,
  CHEQUE_STATUSES,
  CUSTOMER_ENTRY_TYPES,
  CUSTOMER_PAYMENT_METHODS,
  PAYMENT_METHODS,
  PRICE_TIERS,
  PRODUCT_UNITS,
  RECEIPT_ITEM_NAMES,
  RECEIPT_LANGUAGES,
  ROLES,
  SALE_RETURN_KINDS,
  SHOP_STATUSES,
  STOCK_ADJUSTMENT_REASONS,
  STOCK_MOVEMENT_TYPES,
  SUPPLIER_ENTRY_TYPES,
  SUPPLIER_PAYMENT_METHODS,
  USER_STATUSES,
} from '@kyndex-pos/shared-contracts';

export const userRoleEnum = pgEnum('user_role', ROLES);
export const userStatusEnum = pgEnum('user_status', USER_STATUSES);
export const shopStatusEnum = pgEnum('shop_status', SHOP_STATUSES);
export const auditOutcomeEnum = pgEnum('audit_outcome', AUDIT_OUTCOMES);
export const productUnitEnum = pgEnum('product_unit', PRODUCT_UNITS);
export const stockMovementTypeEnum = pgEnum(
  'stock_movement_type',
  STOCK_MOVEMENT_TYPES,
);
export const stockAdjustmentReasonEnum = pgEnum(
  'stock_adjustment_reason',
  STOCK_ADJUSTMENT_REASONS,
);
export const priceTierEnum = pgEnum('price_tier', PRICE_TIERS);
export const paymentMethodEnum = pgEnum('payment_method', PAYMENT_METHODS);
export const customerPaymentMethodEnum = pgEnum(
  'customer_payment_method',
  CUSTOMER_PAYMENT_METHODS,
);
export const saleReturnKindEnum = pgEnum('sale_return_kind', SALE_RETURN_KINDS);
export const customerEntryTypeEnum = pgEnum(
  'customer_entry_type',
  CUSTOMER_ENTRY_TYPES,
);
export const supplierEntryTypeEnum = pgEnum(
  'supplier_entry_type',
  SUPPLIER_ENTRY_TYPES,
);
export const supplierPaymentMethodEnum = pgEnum(
  'supplier_payment_method',
  SUPPLIER_PAYMENT_METHODS,
);
export const chequeDirectionEnum = pgEnum(
  'cheque_direction',
  CHEQUE_DIRECTIONS,
);
export const chequeStatusEnum = pgEnum('cheque_status', CHEQUE_STATUSES);
export const cashMovementTypeEnum = pgEnum(
  'cash_movement_type',
  CASH_MOVEMENT_TYPES,
);
export const cashMovementReasonEnum = pgEnum(
  'cash_movement_reason',
  CASH_MOVEMENT_REASONS,
);
export const receiptLanguageEnum = pgEnum(
  'receipt_language',
  RECEIPT_LANGUAGES,
);
export const receiptItemNamesEnum = pgEnum(
  'receipt_item_names',
  RECEIPT_ITEM_NAMES,
);
