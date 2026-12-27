import { resolvePermissions, type Role } from '@kyndex-pos/shared-contracts';
import { ApiError } from '../../common/errors/api-error';
import type { Principal } from '../auth/principal';
import {
  assertCanCreateRole,
  assertCanManageUser,
  assertNotSelf,
  canViewUser,
  resolveNewUserShopId,
  validateGrants,
} from './users.policy';

const SHOP_A = '00000000-0000-4000-8000-00000000000a';
const SHOP_B = '00000000-0000-4000-8000-00000000000b';

function principal(
  role: Role,
  shopId: string | null,
  userId = 'actor',
): Principal {
  return {
    userId,
    cognitoSub: `sub-${userId}`,
    role,
    shopId,
    fullName: 'Actor',
    permissions: new Set(resolvePermissions(role)),
  };
}

const superAdmin = principal('super_admin', null);
const adminA = principal('admin', SHOP_A);

function codeOf(run: () => unknown): string | undefined {
  try {
    run();
  } catch (error) {
    return error instanceof ApiError
      ? `${error.getStatus()}:${error.code}`
      : 'non-api-error';
  }
  return undefined;
}

describe('users policy', () => {
  describe('creating users', () => {
    it('lets only super admins create super admins', () => {
      expect(
        codeOf(() => assertCanCreateRole(superAdmin, 'super_admin')),
      ).toBeUndefined();
      expect(codeOf(() => assertCanCreateRole(adminA, 'super_admin'))).toBe(
        '403:FORBIDDEN',
      );
      expect(
        codeOf(() => assertCanCreateRole(adminA, 'admin')),
      ).toBeUndefined();
      expect(
        codeOf(() => assertCanCreateRole(adminA, 'cashier')),
      ).toBeUndefined();
    });

    it('places an admin’s new staff in the admin’s shop', () => {
      expect(resolveNewUserShopId(adminA, 'cashier', undefined)).toBe(SHOP_A);
      expect(resolveNewUserShopId(adminA, 'admin', SHOP_A)).toBe(SHOP_A);
    });

    it('stops admins adding staff to another shop', () => {
      expect(
        codeOf(() => resolveNewUserShopId(adminA, 'cashier', SHOP_B)),
      ).toBe('403:FORBIDDEN');
    });

    it('requires super admins to choose a shop for shop roles', () => {
      expect(
        codeOf(() => resolveNewUserShopId(superAdmin, 'admin', undefined)),
      ).toBe('400:VALIDATION_FAILED');
      expect(resolveNewUserShopId(superAdmin, 'admin', SHOP_B)).toBe(SHOP_B);
    });

    it('never puts a super admin in a shop', () => {
      expect(
        resolveNewUserShopId(superAdmin, 'super_admin', undefined),
      ).toBeNull();
      expect(
        codeOf(() => resolveNewUserShopId(superAdmin, 'super_admin', SHOP_A)),
      ).toBe('400:VALIDATION_FAILED');
    });
  });

  describe('tenant isolation', () => {
    const cashierA = { id: 'c1', role: 'cashier' as const, shopId: SHOP_A };
    const cashierB = { id: 'c2', role: 'cashier' as const, shopId: SHOP_B };
    const otherSuperAdmin = {
      id: 's2',
      role: 'super_admin' as const,
      shopId: null,
    };

    it('lets admins see and manage only their own shop’s users', () => {
      expect(canViewUser(adminA, cashierA)).toBe(true);
      expect(canViewUser(adminA, cashierB)).toBe(false);
      expect(
        codeOf(() => assertCanManageUser(adminA, cashierA)),
      ).toBeUndefined();
      // Another shop's user is reported as missing, not forbidden, to avoid leaking existence.
      expect(codeOf(() => assertCanManageUser(adminA, cashierB))).toBe(
        '404:NOT_FOUND',
      );
    });

    it('hides super admins from shop admins', () => {
      expect(canViewUser(adminA, otherSuperAdmin)).toBe(false);
      expect(codeOf(() => assertCanManageUser(adminA, otherSuperAdmin))).toBe(
        '404:NOT_FOUND',
      );
    });

    it('lets super admins manage everyone', () => {
      expect(
        codeOf(() => assertCanManageUser(superAdmin, cashierB)),
      ).toBeUndefined();
      expect(
        codeOf(() => assertCanManageUser(superAdmin, otherSuperAdmin)),
      ).toBeUndefined();
    });

    it('prevents disabling your own account', () => {
      const self = { id: 'actor', role: 'admin' as const, shopId: SHOP_A };
      expect(codeOf(() => assertNotSelf(adminA, self, 'disable'))).toBe(
        '400:VALIDATION_FAILED',
      );
      expect(
        codeOf(() => assertNotSelf(adminA, cashierA, 'disable')),
      ).toBeUndefined();
    });
  });

  describe('permission grants', () => {
    it('accepts assignable cashier permissions, de-duplicated', () => {
      expect(
        validateGrants('cashier', [
          'inventory:adjust',
          'inventory:adjust',
          'reports:read',
        ]),
      ).toEqual(['inventory:adjust', 'reports:read']);
    });

    it('rejects permissions a cashier must never have', () => {
      expect(codeOf(() => validateGrants('cashier', ['users:manage']))).toBe(
        '400:VALIDATION_FAILED',
      );
      expect(codeOf(() => validateGrants('cashier', ['shops:manage']))).toBe(
        '400:VALIDATION_FAILED',
      );
    });

    it('rejects grants for roles that already have everything', () => {
      expect(codeOf(() => validateGrants('admin', ['reports:read']))).toBe(
        '400:VALIDATION_FAILED',
      );
      expect(validateGrants('admin', [])).toEqual([]);
    });
  });
});
