import {
  IconBuildingStore,
  IconLogout,
  IconUserCircle,
} from '@tabler/icons-react';
import Link from 'next/link';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { ROLE_LABELS } from '@kyndex-pos/shared-contracts';
import { AppShell, SIDEBAR_COOKIE } from '../../components/app-shell';
import { NavLink } from '../../components/nav-link';
import { Brand } from '../../components/ui';
import { UserMenu } from '../../components/user-menu';
import { getCurrentUser } from '../../lib/auth/session';
import { navigationFor } from '../../lib/navigation';
import { logoutAction } from './actions';

// Every page here depends on the signed-in user.
export const dynamic = 'force-dynamic';

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words.at(-1)] : words;
  return (
    letters
      .map((word) => word?.[0] ?? '')
      .join('')
      .toUpperCase() || '?'
  );
}

export default async function AppLayout({ children }: { children: ReactNode }) {
  const [user, cookieStore] = await Promise.all([getCurrentUser(), cookies()]);
  const sections = navigationFor(user);
  const role = ROLE_LABELS[user.role];

  const navigation = sections.map((section) => (
    <div key={section.label} className="nav">
      <div className="nav__label">{section.label}</div>
      {section.items.map((item) => (
        <NavLink
          key={item.href}
          href={item.href}
          label={item.label}
          icon={item.icon}
        />
      ))}
    </div>
  ));

  const header = (
    <>
      <div className="topbar__spacer" />
      <span className="shop-chip" title="Your shop">
        <IconBuildingStore size={16} stroke={1.75} aria-hidden="true" />
        <span className="shop-chip__name">
          {user.shop ? user.shop.name : 'All shops'}
        </span>
      </span>
      <UserMenu
        label={`Account menu for ${user.fullName}`}
        trigger={
          <>
            <span className="avatar" aria-hidden="true">
              {initials(user.fullName)}
            </span>
            <span className="user-menu__who">
              <span className="user-menu__name">{user.fullName}</span>
              <span className="user-menu__role">{role}</span>
            </span>
          </>
        }
      >
        <div className="user-menu__head">
          <div className="user-menu__name">{user.fullName}</div>
          <div className="user-menu__role">{user.email ?? user.username}</div>
          <div className="user-menu__role">
            {role}
            {user.shop ? ` · ${user.shop.name}` : ''}
          </div>
        </div>
        <Link href="/account" className="user-menu__item">
          <IconUserCircle size={16} stroke={1.75} aria-hidden="true" />
          Account
        </Link>
        <form action={logoutAction}>
          <button
            type="submit"
            className="user-menu__item user-menu__item--danger"
          >
            <IconLogout size={16} stroke={1.75} aria-hidden="true" />
            Sign out
          </button>
        </form>
      </UserMenu>
    </>
  );

  return (
    <AppShell
      initialCollapsed={cookieStore.get(SIDEBAR_COOKIE)?.value === 'collapsed'}
      brand={<Brand tagline={false} />}
      navigation={navigation}
      header={header}
    >
      {children}
    </AppShell>
  );
}
