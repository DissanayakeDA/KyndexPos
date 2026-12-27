import {
  ASSIGNABLE_PERMISSIONS,
  type Permission,
  ROLE_LABELS,
  type Role,
} from '@kyndex-pos/shared-contracts';
import { ApiError } from '../../common/errors/api-error';
import { isSuperAdmin, type Principal } from '../auth/principal';

/**
 * Rules for who may manage whom. Pure functions, so the rules can be tested
 * exhaustively without a database or Cognito.
 *
 * - Super admins manage everyone, including other super admins.
 * - Admins manage admins and cashiers of their own shop only.
 * - Nobody can disable themselves (prevents lock-out).
 */

export interface ManagedUser {
  id: string;
  role: Role;
  shopId: string | null;
}

export function assertCanCreateRole(principal: Principal, role: Role): void {
  if (isSuperAdmin(principal)) return;
  if (role === 'super_admin') {
    throw ApiError.forbidden(
      'FORBIDDEN',
      'Only a super admin can create super admins',
    );
  }
}

/** Decides which shop a new user belongs to. */
export function resolveNewUserShopId(
  principal: Principal,
  role: Role,
  requestedShopId: string | undefined,
): string | null {
  if (role === 'super_admin') {
    if (requestedShopId) {
      throw ApiError.badRequest(
        'VALIDATION_FAILED',
        'Super admins do not belong to a shop',
      );
    }
    return null;
  }
  if (isSuperAdmin(principal)) {
    if (!requestedShopId) {
      throw ApiError.badRequest(
        'VALIDATION_FAILED',
        'Choose the shop this user belongs to',
      );
    }
    return requestedShopId;
  }
  if (requestedShopId && requestedShopId !== principal.shopId) {
    throw ApiError.forbidden(
      'FORBIDDEN',
      'You can only add staff to your own shop',
    );
  }
  return principal.shopId;
}

/** True if the principal may see the user. Used to return 404 for other tenants' users. */
export function canViewUser(
  principal: Principal,
  target: ManagedUser,
): boolean {
  return (
    isSuperAdmin(principal) ||
    (target.shopId !== null && target.shopId === principal.shopId)
  );
}

export function assertCanManageUser(
  principal: Principal,
  target: ManagedUser,
): void {
  if (!canViewUser(principal, target))
    throw ApiError.notFound('User not found');
  if (!isSuperAdmin(principal) && target.role === 'super_admin') {
    throw ApiError.forbidden('FORBIDDEN', 'You cannot manage a super admin');
  }
}

export function assertNotSelf(
  principal: Principal,
  target: ManagedUser,
  action: string,
): void {
  if (principal.userId === target.id) {
    throw ApiError.badRequest(
      'VALIDATION_FAILED',
      `You cannot ${action} your own account`,
    );
  }
}

/** Validates extra permission grants for a role. Returns them de-duplicated. */
export function validateGrants(
  role: Role,
  permissions: readonly Permission[],
): Permission[] {
  const unique = [...new Set(permissions)];
  if (unique.length === 0) return [];

  const assignable = ASSIGNABLE_PERMISSIONS[role];
  if (assignable.length === 0) {
    throw ApiError.badRequest(
      'VALIDATION_FAILED',
      `${ROLE_LABELS[role]}s already have every permission of their role. Extra permissions only apply to cashiers.`,
    );
  }
  const invalid = unique.filter(
    (permission) => !assignable.includes(permission),
  );
  if (invalid.length > 0) {
    throw ApiError.badRequest(
      'VALIDATION_FAILED',
      `These permissions cannot be granted to a ${ROLE_LABELS[role].toLowerCase()}: ${invalid.join(', ')}`,
    );
  }
  return unique;
}
