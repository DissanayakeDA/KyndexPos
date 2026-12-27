import { describe, expect, it } from 'vitest';
import type { Permission } from '@kyndex-pos/shared-contracts';
import type { Principal } from '../auth/principal';
import { canSeeCost, readShopFilter, resolveWriteShopId } from './shop-scope';

const SHOP = '0b6c5f0e-3d0a-4b8e-9a51-6a1f5d2c9e01';
const OTHER = '7d3e1a42-5b6c-4f8d-8e90-1c2b3a4d5e6f';

function principal(
  role: Principal['role'],
  permissions: Permission[] = [],
): Principal {
  return {
    userId: 'u1',
    cognitoSub: 's1',
    role,
    shopId: role === 'super_admin' ? null : SHOP,
    fullName: 'Test',
    permissions: new Set(permissions),
  };
}

function errorOf(fn: () => unknown) {
  try {
    fn();
  } catch (error) {
    return (error as { getStatus(): number }).getStatus();
  }
  return null;
}

describe('resolveWriteShopId', () => {
  it('uses the shop of shop staff', () => {
    expect(resolveWriteShopId(principal('admin'), undefined)).toBe(SHOP);
    expect(resolveWriteShopId(principal('cashier'), SHOP)).toBe(SHOP);
  });

  it('stops shop staff writing to another shop', () => {
    expect(errorOf(() => resolveWriteShopId(principal('admin'), OTHER))).toBe(
      403,
    );
  });

  it('makes a super admin name the shop', () => {
    expect(resolveWriteShopId(principal('super_admin'), OTHER)).toBe(OTHER);
    expect(
      errorOf(() => resolveWriteShopId(principal('super_admin'), undefined)),
    ).toBe(400);
  });
});

describe('readShopFilter', () => {
  it('confines shop staff to their shop whatever they ask for', () => {
    expect(readShopFilter(principal('cashier'), OTHER)).toBe(SHOP);
  });

  it('lets a super admin filter by any shop or none', () => {
    expect(readShopFilter(principal('super_admin'), OTHER)).toBe(OTHER);
    expect(readShopFilter(principal('super_admin'), undefined)).toBeUndefined();
  });
});

describe('canSeeCost', () => {
  it('shows buying prices only to people who manage products', () => {
    expect(canSeeCost(principal('admin', ['products:manage']))).toBe(true);
    expect(canSeeCost(principal('cashier', ['products:read']))).toBe(false);
  });
});
