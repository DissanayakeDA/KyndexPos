'use client';

import {
  IconAddressBook,
  IconBuildingStore,
  IconCash,
  IconCashRegister,
  IconCategory,
  IconChartBar,
  IconClockHour4,
  IconFileInvoice,
  IconHistory,
  IconLayoutGrid,
  IconListDetails,
  IconPackage,
  IconPackageImport,
  IconReceipt,
  IconTruck,
  IconUserCircle,
  IconUsers,
} from '@tabler/icons-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { NavIcon } from '../lib/navigation';

const ICONS = {
  dashboard: IconLayoutGrid,
  analysis: IconChartBar,
  billing: IconCashRegister,
  sales: IconReceipt,
  cash: IconCash,
  shifts: IconClockHour4,
  customers: IconAddressBook,
  products: IconPackage,
  categories: IconCategory,
  stock: IconHistory,
  'goods-received': IconPackageImport,
  suppliers: IconTruck,
  staff: IconUsers,
  receipt: IconFileInvoice,
  shops: IconBuildingStore,
  'audit-logs': IconListDetails,
  account: IconUserCircle,
} satisfies Record<NavIcon, unknown>;

export function NavLink({
  href,
  label,
  icon,
}: {
  href: string;
  label: string;
  icon: NavIcon;
}) {
  const pathname = usePathname();
  const active = pathname === href || pathname.startsWith(`${href}/`);
  const Icon = ICONS[icon];
  return (
    <Link
      href={href}
      className="nav__link"
      aria-current={active ? 'page' : undefined}
      // Tooltip for the collapsed sidebar, where only the icon shows.
      title={label}
    >
      <Icon className="nav__icon" size={16} stroke={1.75} aria-hidden="true" />
      <span className="nav__text">{label}</span>
    </Link>
  );
}
