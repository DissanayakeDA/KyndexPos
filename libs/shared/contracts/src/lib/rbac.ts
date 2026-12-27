/**
 * Role-based access control catalogue: the single source of truth for roles and
 * permissions, shared by the API (enforcement) and the web app (showing or hiding UI).
 *
 * Model:
 * - Every user has exactly one role.
 * - A role grants a fixed set of default permissions.
 * - Admins can grant cashiers extra permissions, but only from `ASSIGNABLE_PERMISSIONS`.
 * - Effective permissions = role defaults ∪ assignable extra grants.
 * - Only a super admin works across shops. Everyone else is confined to their own shop.
 */

export const ROLES = ['super_admin', 'admin', 'cashier'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  cashier: 'Cashier',
};

export const PERMISSIONS = [
  // Platform (super admin only)
  'shops:read',
  'shops:manage',
  'audit-logs:read',
  'platform-settings:manage',
  // Shop administration
  'shop-settings:manage',
  'users:read',
  'users:manage',
  // Sales
  'sales:create',
  'sales:read-own',
  'sales:read-all',
  'sales:void',
  'sales:discount',
  'cash:manage',
  // Customers
  'customers:read',
  'customers:manage',
  // Catalogue
  'products:read',
  'products:manage',
  // Inventory
  'inventory:read',
  'inventory:receive',
  'inventory:adjust',
  'inventory:transfer',
  // Suppliers
  'suppliers:read',
  'suppliers:manage',
  'suppliers:pay',
  // Reporting
  'reports:read',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export type PermissionGroup =
  | 'Platform'
  | 'Shop administration'
  | 'Sales'
  | 'Customers'
  | 'Catalogue'
  | 'Inventory'
  | 'Suppliers'
  | 'Reporting';

export const PERMISSION_DETAILS: Record<
  Permission,
  { label: string; description: string; group: PermissionGroup }
> = {
  'shops:read': {
    label: 'View shops',
    description: 'See every shop on the platform.',
    group: 'Platform',
  },
  'shops:manage': {
    label: 'Manage shops',
    description: 'Create, rename and suspend shops.',
    group: 'Platform',
  },
  'audit-logs:read': {
    label: 'View audit logs',
    description:
      'Monitor sign-ins and administrative activity across the system.',
    group: 'Platform',
  },
  'platform-settings:manage': {
    label: 'Manage platform settings',
    description: 'Change system-wide configuration.',
    group: 'Platform',
  },
  'shop-settings:manage': {
    label: 'Manage shop settings',
    description: 'Change shop details, receipts, taxes and other settings.',
    group: 'Shop administration',
  },
  'users:read': {
    label: 'View staff',
    description: 'See the shop’s admins and cashiers.',
    group: 'Shop administration',
  },
  'users:manage': {
    label: 'Manage staff',
    description:
      'Invite staff, change permissions, reset passwords, disable accounts.',
    group: 'Shop administration',
  },
  'sales:create': {
    label: 'Make sales',
    description: 'Ring up sales at the till.',
    group: 'Sales',
  },
  'sales:read-own': {
    label: 'View own sales',
    description: 'See sales they made.',
    group: 'Sales',
  },
  'sales:read-all': {
    label: 'View all sales',
    description: 'See every sale in the shop.',
    group: 'Sales',
  },
  'sales:void': {
    label: 'Void and refund sales',
    description: 'Cancel or refund completed sales.',
    group: 'Sales',
  },
  'sales:discount': {
    label: 'Give discounts',
    description:
      'Give item discounts and waive small amounts off a bill (151 → 150).',
    group: 'Sales',
  },
  'cash:manage': {
    label: 'Manage the cash drawer',
    description:
      'Put cash into the drawer or take it out without an admin’s PIN, use the till without being on shift, end anyone’s shift, and see what should have been in the drawer and whether each shift was over or short. Without it, cashiers use the till only on their own shift, need an admin to approve each cash in or out, and count the drawer without seeing what should be there.',
    group: 'Sales',
  },
  'customers:read': {
    label: 'View customers',
    description: 'See customers and how much they owe.',
    group: 'Customers',
  },
  'customers:manage': {
    label: 'Manage customers',
    description: 'Add and edit customers, and take payments of what they owe.',
    group: 'Customers',
  },
  'products:read': {
    label: 'View products',
    description: 'See products, prices and barcodes.',
    group: 'Catalogue',
  },
  'products:manage': {
    label: 'Manage products',
    description: 'Create and edit products, retail and wholesale prices.',
    group: 'Catalogue',
  },
  'inventory:read': {
    label: 'Check stock',
    description: 'See stock quantities.',
    group: 'Inventory',
  },
  'inventory:receive': {
    label: 'Add inventory records',
    description: 'Record incoming stock (goods received).',
    group: 'Inventory',
  },
  'inventory:adjust': {
    label: 'Adjust stock',
    description: 'Correct stock counts and record damaged or expired items.',
    group: 'Inventory',
  },
  'inventory:transfer': {
    label: 'Transfer stock',
    description: 'Move stock between locations.',
    group: 'Inventory',
  },
  'suppliers:read': {
    label: 'View suppliers',
    description:
      'See suppliers, what the shop owes them, and goods received notes with buying prices. With “Add inventory records”, enter GRNs.',
    group: 'Suppliers',
  },
  'suppliers:manage': {
    label: 'Manage suppliers',
    description: 'Add and edit suppliers.',
    group: 'Suppliers',
  },
  'suppliers:pay': {
    label: 'Pay suppliers',
    description:
      'Record payments to suppliers in cash, by bank transfer or by cheque, when entering a GRN or later.',
    group: 'Suppliers',
  },
  'reports:read': {
    label: 'View analysis',
    description:
      'See the Analysis pages for the whole shop: profit by day or over any dates, the sales trend, busy hours, best-selling products and stock alerts. Also shows the profit on each bill.',
    group: 'Reporting',
  },
};

/** Permissions that only make sense platform-wide. Never granted to shop roles. */
export const PLATFORM_PERMISSIONS: readonly Permission[] = [
  'shops:read',
  'shops:manage',
  'audit-logs:read',
  'platform-settings:manage',
];

const SHOP_PERMISSIONS = PERMISSIONS.filter(
  (p) => !PLATFORM_PERMISSIONS.includes(p),
);

export const ROLE_DEFAULT_PERMISSIONS: Record<Role, readonly Permission[]> = {
  super_admin: PERMISSIONS,
  admin: SHOP_PERMISSIONS,
  cashier: [
    'sales:create',
    'sales:read-own',
    'customers:read',
    'customers:manage',
    'products:read',
    'inventory:read',
    'inventory:receive',
  ],
};

/** Extra permissions an admin may grant per role, on top of the role defaults. */
export const ASSIGNABLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  super_admin: [],
  admin: [],
  cashier: [
    'sales:discount',
    'sales:read-all',
    'sales:void',
    'cash:manage',
    'products:manage',
    'inventory:adjust',
    'inventory:transfer',
    'suppliers:read',
    'suppliers:manage',
    'suppliers:pay',
    'reports:read',
  ],
};

/**
 * Extra permissions ticked by default when a new user of the role is added.
 * Unlike role defaults, an admin can take them away later.
 */
export const DEFAULT_GRANTS: Record<Role, readonly Permission[]> = {
  super_admin: [],
  admin: [],
  cashier: ['sales:discount'],
};

export function isPermission(value: string): value is Permission {
  return (PERMISSIONS as readonly string[]).includes(value);
}

/** Effective permissions of a user. Grants outside the role's assignable set are ignored. */
export function resolvePermissions(
  role: Role,
  granted: readonly string[] = [],
): Permission[] {
  const assignable = ASSIGNABLE_PERMISSIONS[role];
  const effective = new Set<Permission>(ROLE_DEFAULT_PERMISSIONS[role]);
  for (const permission of granted) {
    if (isPermission(permission) && assignable.includes(permission)) {
      effective.add(permission);
    }
  }
  return PERMISSIONS.filter((p) => effective.has(p));
}

export function hasPermissions(
  userPermissions: readonly Permission[] | ReadonlySet<Permission>,
  required: readonly Permission[],
): boolean {
  const set =
    userPermissions instanceof Set ? userPermissions : new Set(userPermissions);
  return required.every((permission) => set.has(permission));
}
