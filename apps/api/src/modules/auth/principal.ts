import type { Request } from 'express';
import type { Permission, Role } from '@kyndex-pos/shared-contracts';
import { ApiError } from '../../common/errors/api-error';

/** The authenticated caller, attached to the request by `JwtAuthGuard`. */
export interface Principal {
  userId: string;
  cognitoSub: string;
  role: Role;
  /** Null for super admins, who work across shops. */
  shopId: string | null;
  fullName: string;
  permissions: ReadonlySet<Permission>;
}

/** An Express request after `JwtAuthGuard` has run. */
export type AuthenticatedRequest = Request & {
  principal?: Principal;
  accessToken?: string;
};

export function isSuperAdmin(principal: Principal): boolean {
  return principal.role === 'super_admin';
}

/**
 * The tenant boundary: anyone but a super admin may only act on their own shop.
 * Use `ApiError.notFound` instead where hiding a resource's existence matters.
 */
export function assertShopAccess(
  principal: Principal,
  shopId: string | null,
): void {
  if (isSuperAdmin(principal)) return;
  if (shopId === null || principal.shopId !== shopId) {
    throw ApiError.forbidden('FORBIDDEN', 'You can only access your own shop');
  }
}

export function canAccessShop(
  principal: Principal,
  shopId: string | null,
): boolean {
  return (
    isSuperAdmin(principal) || (shopId !== null && principal.shopId === shopId)
  );
}
