import { resolvePermissions } from '@kyndex-pos/shared-contracts';
import { firstApprover, missingApproval } from '../src/lib/approval';
import { cashAccess, canSeeCash, seesAllCash } from '../src/lib/cash';

const shop = { id: 'shop', name: 'Test shop' };

describe('cash access', () => {
  it('lets admins move cash on their own and see everyone’s', () => {
    const admin = { permissions: resolvePermissions('admin'), shop };
    expect(cashAccess(admin)).toBe('own');
    expect(seesAllCash(admin)).toBe(true);
  });

  it('asks a cashier for an admin’s approval, and shows them their own', () => {
    const cashier = { permissions: resolvePermissions('cashier'), shop };
    expect(canSeeCash(cashier)).toBe(true);
    expect(cashAccess(cashier)).toBe('approval');
    expect(seesAllCash(cashier)).toBe(false);
  });

  it('lets a cashier given the permission move cash on their own', () => {
    const trusted = {
      permissions: resolvePermissions('cashier', ['cash:manage']),
      shop,
    };
    expect(cashAccess(trusted)).toBe('own');
    expect(seesAllCash(trusted)).toBe(true);
  });

  it('lets a super admin look but not move cash: they have no drawer', () => {
    const owner = {
      permissions: resolvePermissions('super_admin'),
      shop: null,
    };
    expect(canSeeCash(owner)).toBe(true);
    expect(cashAccess(owner)).toBeNull();
  });

  it('keeps out people who neither bill nor move cash', () => {
    expect(canSeeCash({ permissions: ['products:read'], shop })).toBe(false);
    expect(cashAccess({ permissions: ['products:read'], shop })).toBeNull();
  });
});

describe('missingApproval', () => {
  it('needs the admin and a PIN of 4 to 6 digits', () => {
    expect(missingApproval('', '')).toEqual({
      'approval.approverId': 'Choose the admin',
      'approval.pin': 'The admin types their PIN',
    });
    expect(missingApproval('a1', '123')).toEqual({
      'approval.pin': 'The admin types their PIN',
    });
    expect(missingApproval('a1', '2580')).toEqual({});
  });

  it('picks the only admin, and nobody when there are more', () => {
    expect(firstApprover([{ id: 'a1' }])).toBe('a1');
    expect(firstApprover([{ id: 'a1' }, { id: 'a2' }])).toBe('');
    expect(firstApprover(null)).toBe('');
  });
});
