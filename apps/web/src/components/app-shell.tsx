'use client';

import { IconChevronsLeft, IconMenu2, IconX } from '@tabler/icons-react';
import type { MouseEvent, ReactNode } from 'react';
import { useEffect, useRef, useState } from 'react';

/** Remembers the collapsed sidebar, so the server renders it the same way. */
export const SIDEBAR_COOKIE = 'kx_sidebar';

/**
 * The signed-in layout: sidebar, header and page. On wide screens the sidebar
 * collapses to icons; below 992px it is a drawer opened from the header.
 */
export function AppShell({
  initialCollapsed,
  brand,
  navigation,
  header,
  children,
}: {
  initialCollapsed: boolean;
  brand: ReactNode;
  navigation: ReactNode;
  header: ReactNode;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `${SIDEBAR_COOKIE}=${next ? 'collapsed' : 'expanded'}; path=/; max-age=31536000; samesite=lax`;
  }

  function closeDrawer() {
    setDrawerOpen(false);
    menuButton.current?.focus();
  }

  // Following a link closes the drawer.
  function onNavigationClick(event: MouseEvent<HTMLElement>) {
    if ((event.target as Element).closest('a')) setDrawerOpen(false);
  }

  useEffect(() => {
    if (!drawerOpen) return;
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDrawerOpen(false);
        menuButton.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  return (
    <div
      className="app-shell"
      data-collapsed={collapsed || undefined}
      data-drawer-open={drawerOpen || undefined}
    >
      <aside className="sidebar" id="app-sidebar">
        <div className="sidebar__logo">
          {brand}
          <button
            type="button"
            className="sidebar__toggle"
            onClick={toggleCollapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            aria-controls="app-sidebar"
          >
            <IconChevronsLeft size={16} stroke={2} aria-hidden="true" />
          </button>
          <button
            ref={closeButton}
            type="button"
            className="icon-button sidebar__close"
            onClick={closeDrawer}
            aria-label="Close menu"
          >
            <IconX size={18} stroke={1.75} aria-hidden="true" />
          </button>
        </div>
        <nav
          className="sidebar__nav"
          aria-label="Main"
          onClick={onNavigationClick}
        >
          {navigation}
        </nav>
      </aside>
      <div
        className="sidebar-backdrop"
        aria-hidden="true"
        onClick={closeDrawer}
      />
      <div className="app-main">
        <header className="topbar">
          <button
            ref={menuButton}
            type="button"
            className="icon-button topbar__menu"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open menu"
            aria-expanded={drawerOpen}
            aria-controls="app-sidebar"
          >
            <IconMenu2 size={18} stroke={1.75} aria-hidden="true" />
          </button>
          {header}
        </header>
        <main className="main">{children}</main>
      </div>
    </div>
  );
}
