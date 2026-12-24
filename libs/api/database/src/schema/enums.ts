import { pgEnum } from 'drizzle-orm/pg-core';
import {
  AUDIT_OUTCOMES,
  ROLES,
  SHOP_STATUSES,
  USER_STATUSES,
} from '@kyndex-pos/shared-contracts';

export const userRoleEnum = pgEnum('user_role', ROLES);
export const userStatusEnum = pgEnum('user_status', USER_STATUSES);
export const shopStatusEnum = pgEnum('shop_status', SHOP_STATUSES);
export const auditOutcomeEnum = pgEnum('audit_outcome', AUDIT_OUTCOMES);
