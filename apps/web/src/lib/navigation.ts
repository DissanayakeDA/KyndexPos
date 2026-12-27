import type { CurrentUser, Permission } from '@kyndex-pos/shared-contracts';
import { hasPermissions } from '@kyndex-pos/shared-contracts';

/** Names of the sidebar icons; components/nav-link.tsx maps them to icons. */
export type NavIcon =
  | 'dashboard'
  | 'analysis'
  | 'billing'
  | 'sales'
  | 'cash'
  | 'shifts'
  | 'customers'
  | 'products'
  | 'categories'
  | 'stock'
  | 'goods-received'
  | 'suppliers'
  | 'staff'
  | 'receipt'
  | 'shops'
  | 'audit-logs'
  | 'account';

export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
  /** All of these are required to see the item. Empty means every signed-in user. */
  permissions: Permission[];
  /** Only for users of a shop: settings of the shop itself. */
  shopOnly?: boolean;
}

export interface NavSection {
  label: string;
  items: NavItem[];
}

/**
 * The app's navigation. Items are hidden when the user lacks the permissions,
 * but hiding is only a convenience: every page checks again and the API
 * enforces the same permissions on every request.
 */
export const NAVIGATION: NavSection[] = [
  {
    label: 'Overview',
    items: [
      {
        href: '/dashboard',
        label: 'Dashboard',
        icon: 'dashboard',
        permissions: [],
      },
      {
        href: '/analysis',
        label: 'Analysis',
        icon: 'analysis',
        permissions: ['reports:read'],
      },
    ],
  },
  {
    label: 'Sales',
    items: [
      {
        href: '/pos',
        label: 'Billing',
        icon: 'billing',
        permissions: ['sales:create'],
      },
      {
        href: '/sales',
        label: 'Sales',
        icon: 'sales',
        permissions: ['sales:read-own'],
      },
      {
        href: '/cash',
        label: 'Cash in and out',
        icon: 'cash',
        permissions: ['sales:create'],
      },
      {
        href: '/shifts',
        label: 'Shifts',
        icon: 'shifts',
        permissions: ['sales:create'],
      },
      {
        href: '/customers',
        label: 'Customers',
        icon: 'customers',
        permissions: ['customers:read'],
      },
    ],
  },
  {
    label: 'Catalogue',
    items: [
      {
        href: '/products',
        label: 'Products',
        icon: 'products',
        permissions: ['products:read'],
      },
      {
        href: '/categories',
        label: 'Categories',
        icon: 'categories',
        permissions: ['products:read'],
      },
    ],
  },
  {
    label: 'Inventory',
    items: [
      {
        href: '/grn',
        label: 'Goods received',
        icon: 'goods-received',
        permissions: ['suppliers:read'],
      },
      {
        href: '/suppliers',
        label: 'Suppliers',
        icon: 'suppliers',
        permissions: ['suppliers:read'],
      },
      {
        href: '/stock',
        label: 'Stock history',
        icon: 'stock',
        permissions: ['inventory:read'],
      },
    ],
  },
  {
    label: 'Administration',
    items: [
      {
        href: '/users',
        label: 'Staff',
        icon: 'staff',
        permissions: ['users:read'],
      },
      {
        href: '/receipt-settings',
        label: 'Receipt',
        icon: 'receipt',
        permissions: ['shop-settings:manage'],
        shopOnly: true,
      },
      {
        href: '/shops',
        label: 'Shops',
        icon: 'shops',
        permissions: ['shops:read'],
      },
      {
        href: '/audit-logs',
        label: 'Audit logs',
        icon: 'audit-logs',
        permissions: ['audit-logs:read'],
      },
    ],
  },
  {
    label: 'You',
    items: [
      {
        href: '/account',
        label: 'Account',
        icon: 'account',
        permissions: [],
      },
    ],
  },
];

export function navigationFor(
  user: Pick<CurrentUser, 'permissions' | 'shop'>,
): NavSection[] {
  return NAVIGATION.map((section) => ({
    ...section,
    items: section.items.filter(
      (item) =>
        hasPermissions(user.permissions, item.permissions) &&
        (!item.shopOnly || user.shop !== null),
    ),
  })).filter((section) => section.items.length > 0);
}
