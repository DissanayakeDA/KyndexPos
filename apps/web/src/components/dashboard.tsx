import type { Icon } from '@tabler/icons-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

/** Solid coloured summary tile, after the template's top dashboard row. */
export function StatTile({
  tone,
  icon: TileIcon,
  label,
  value,
}: {
  tone: 'accent' | 'brand' | 'teal' | 'info';
  icon: Icon;
  label: string;
  value: ReactNode;
}) {
  return (
    <div className={`stat-tile stat-tile--${tone}`}>
      <span className="stat-tile__icon" aria-hidden="true">
        <TileIcon size={24} stroke={1.75} />
      </span>
      <div className="stat-tile__text">
        <div className="stat-tile__label">{label}</div>
        <div className="stat-tile__value">{value}</div>
      </div>
    </div>
  );
}

/** White card with a figure, a tinted icon and a footer link. */
export function MetricCard({
  tone,
  icon: CardIcon,
  label,
  value,
  footer,
  href,
}: {
  tone: 'cyan' | 'teal' | 'accent' | 'purple';
  icon: Icon;
  label: string;
  value: ReactNode;
  footer: ReactNode;
  href: string;
}) {
  return (
    <div className="card metric">
      <div className="metric__top">
        <div>
          <div className="metric__value">{value}</div>
          <div className="metric__label">{label}</div>
        </div>
        <span
          className={`metric__icon metric__icon--${tone}`}
          aria-hidden="true"
        >
          <CardIcon size={18} stroke={1.75} />
        </span>
      </div>
      <div className="metric__foot">
        <span>{footer}</span>
        <Link
          href={href}
          className="metric__link"
          aria-label={`View all ${label.toLowerCase()}`}
        >
          View all
        </Link>
      </div>
    </div>
  );
}

/** Card header title with a tinted icon square. */
export function CardTitle({
  icon: TitleIcon,
  children,
}: {
  icon: Icon;
  children: ReactNode;
}) {
  return (
    <h2 className="card__title">
      <span className="card__title-icon" aria-hidden="true">
        <TitleIcon size={16} stroke={1.75} />
      </span>
      {children}
    </h2>
  );
}
