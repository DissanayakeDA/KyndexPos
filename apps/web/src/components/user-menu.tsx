'use client';

import { IconChevronDown } from '@tabler/icons-react';
import type { MouseEvent, ReactNode } from 'react';
import { useEffect, useId, useRef, useState } from 'react';

/**
 * The header's account menu. The trigger and the menu's contents are rendered
 * by the server; this only opens and closes it.
 */
export function UserMenu({
  label,
  trigger,
  children,
}: {
  /** Accessible name of the trigger, e.g. "Account menu for Jane Perera". */
  label: string;
  trigger: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Following a link in the menu closes it.
  function onPanelClick(event: MouseEvent<HTMLElement>) {
    if ((event.target as Element).closest('a')) setOpen(false);
  }

  return (
    <div className="user-menu" ref={root}>
      <button
        ref={button}
        type="button"
        className="user-menu__trigger"
        onClick={() => setOpen((value) => !value)}
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
      >
        {trigger}
        <IconChevronDown
          className="user-menu__chevron"
          size={16}
          stroke={1.75}
          aria-hidden="true"
        />
      </button>
      <div
        id={panelId}
        className="user-menu__panel"
        hidden={!open}
        onClick={onPanelClick}
      >
        {children}
      </div>
    </div>
  );
}
