import type { Permission } from '@kyndex-pos/shared-contracts';

interface CashUser {
  permissions: readonly Permission[];
  shop: unknown;
}

/** May see cash in and out: people at the till, and those who move cash. */
export function canSeeCash(user: CashUser): boolean {
  return (
    user.permissions.includes('cash:manage') ||
    user.permissions.includes('sales:create')
  );
}

/** Sees every movement of the shop, not only their own. */
export function seesAllCash(user: CashUser): boolean {
  return user.permissions.includes('cash:manage');
}

/**
 * How the user records cash in and out: on their own, with an admin's PIN, or
 * not at all. Only at a shop: a super admin has no drawer.
 */
export function cashAccess(user: CashUser): 'own' | 'approval' | null {
  if (!user.shop) return null;
  if (user.permissions.includes('cash:manage')) return 'own';
  if (user.permissions.includes('sales:create')) return 'approval';
  return null;
}
