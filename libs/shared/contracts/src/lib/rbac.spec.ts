import {
  ASSIGNABLE_PERMISSIONS,
  DEFAULT_GRANTS,
  hasPermissions,
  PERMISSIONS,
  PLATFORM_PERMISSIONS,
  resolvePermissions,
  ROLE_DEFAULT_PERMISSIONS,
} from './rbac';

describe('RBAC catalogue', () => {
  it('gives the super admin every permission', () => {
    expect(resolvePermissions('super_admin')).toEqual([...PERMISSIONS]);
  });

  it('gives admins every shop permission and no platform permission', () => {
    const admin = resolvePermissions('admin');

    for (const permission of PLATFORM_PERMISSIONS) {
      expect(admin).not.toContain(permission);
    }
    expect(admin).toEqual(
      expect.arrayContaining([
        'users:manage',
        'sales:read-all',
        'inventory:adjust',
      ]),
    );
  });

  it('gives cashiers the documented defaults', () => {
    expect(resolvePermissions('cashier')).toEqual([
      'sales:create',
      'sales:read-own',
      'customers:read',
      'customers:manage',
      'products:read',
      'inventory:read',
      'inventory:receive',
    ]);
  });

  it('adds assignable grants to a cashier', () => {
    const permissions = resolvePermissions('cashier', [
      'inventory:adjust',
      'reports:read',
    ]);

    expect(permissions).toContain('inventory:adjust');
    expect(permissions).toContain('reports:read');
  });

  it('ignores grants that are not assignable or unknown', () => {
    const permissions = resolvePermissions('cashier', [
      'users:manage',
      'shops:manage',
      'nope',
    ]);

    expect(permissions).toEqual([...ROLE_DEFAULT_PERMISSIONS.cashier]);
  });

  it('never makes platform or staff-management permissions assignable to cashiers', () => {
    const forbidden = [
      ...PLATFORM_PERMISSIONS,
      'users:manage',
      'users:read',
      'shop-settings:manage',
    ];
    for (const permission of forbidden) {
      expect(ASSIGNABLE_PERMISSIONS.cashier).not.toContain(permission);
    }
  });

  it('only pre-ticks permissions an admin can take away again', () => {
    for (const role of ['super_admin', 'admin', 'cashier'] as const) {
      for (const permission of DEFAULT_GRANTS[role]) {
        expect(ASSIGNABLE_PERMISSIONS[role]).toContain(permission);
      }
    }
  });

  it('checks required permissions', () => {
    const granted = resolvePermissions('cashier');

    expect(hasPermissions(granted, ['inventory:read'])).toBe(true);
    expect(
      hasPermissions(new Set(granted), ['inventory:read', 'inventory:adjust']),
    ).toBe(false);
  });
});
