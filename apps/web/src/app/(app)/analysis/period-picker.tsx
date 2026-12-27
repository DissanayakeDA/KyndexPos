'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import {
  analysisQuerySchema,
  type Period,
  periodPresets,
} from '@kyndex-pos/shared-contracts';
import { withQuery } from '../../../components/ui';

/**
 * Picks the days to look at: a quick choice such as "Last 7 days", one day,
 * or a range of dates. Every analysis figure below follows it.
 */
export function PeriodPicker({
  path,
  period,
  today,
  shopId,
  shops,
  keep = {},
}: {
  /** The page the choice opens. */
  path: string;
  period: Period;
  today: string;
  shopId?: string;
  /** For super admins: the shops to choose from. */
  shops?: { id: string; name: string }[] | null;
  /** Other choices of the page to keep, such as how best sellers are ranked. */
  keep?: Record<string, string | undefined>;
}) {
  const router = useRouter();
  const single = period.from === period.to;
  const [mode, setMode] = useState<'day' | 'range'>(single ? 'day' : 'range');
  const [day, setDay] = useState(single ? period.from : period.to);
  const [from, setFrom] = useState(period.from);
  const [to, setTo] = useState(period.to);
  const [error, setError] = useState<string | null>(null);

  const hrefFor = (next: Period, shop = shopId) =>
    withQuery(path, { ...keep, from: next.from, to: next.to, shopId: shop });

  const show = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = mode === 'day' ? { from: day, to: day } : { from, to };
    if (!next.from || !next.to) {
      setError(mode === 'day' ? 'Choose a date' : 'Choose both dates');
      return;
    }
    const checked = analysisQuerySchema.safeParse(next);
    if (!checked.success) {
      setError(checked.error.issues[0]?.message ?? 'Check the dates');
      return;
    }
    setError(null);
    router.push(hrefFor(next));
  };

  return (
    <div className="period">
      <nav className="period__presets" aria-label="Quick choices">
        {periodPresets(today).map((preset) => {
          const on = preset.from === period.from && preset.to === period.to;
          return (
            <Link
              key={preset.label}
              href={hrefFor(preset)}
              className={`chip${on ? ' chip--on' : ''}`}
              aria-current={on ? 'true' : undefined}
            >
              {preset.label}
            </Link>
          );
        })}
      </nav>
      <form className="period__custom" onSubmit={show} noValidate>
        <div className="segmented" role="radiogroup" aria-label="Show">
          {(
            [
              ['day', 'One day'],
              ['range', 'Date range'],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="segmented__option">
              <input
                type="radio"
                name="mode"
                value={value}
                checked={mode === value}
                onChange={() => {
                  setMode(value);
                  setError(null);
                }}
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
        {mode === 'day' ? (
          <label className="filters__date">
            <span className="muted">Date</span>
            <input
              className="input"
              type="date"
              value={day}
              max={today}
              onChange={(event) => setDay(event.target.value)}
            />
          </label>
        ) : (
          <>
            <label className="filters__date">
              <span className="muted">From</span>
              <input
                className="input"
                type="date"
                value={from}
                max={today}
                onChange={(event) => setFrom(event.target.value)}
              />
            </label>
            <label className="filters__date">
              <span className="muted">To</span>
              <input
                className="input"
                type="date"
                value={to}
                max={today}
                onChange={(event) => setTo(event.target.value)}
              />
            </label>
          </>
        )}
        <button type="submit" className="button button--secondary">
          Show
        </button>
        {shops ? (
          <select
            className="select"
            value={shopId ?? ''}
            aria-label="Shop"
            onChange={(event) =>
              router.push(hrefFor(period, event.target.value || undefined))
            }
          >
            <option value="">All shops</option>
            {shops.map((shop) => (
              <option key={shop.id} value={shop.id}>
                {shop.name}
              </option>
            ))}
          </select>
        ) : null}
        {error ? (
          <span className="field__error" role="alert">
            {error}
          </span>
        ) : null}
      </form>
    </div>
  );
}
