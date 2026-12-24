import { pgEnum } from 'drizzle-orm/pg-core';
import {
  AUDIT_OUTCOMES,
  PRODUCT_UNITS,
  ROLES,
  SHOP_STATUSES,
  STOCK_ADJUSTMENT_REASONS,
  STOCK_MOVEMENT_TYPES,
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
