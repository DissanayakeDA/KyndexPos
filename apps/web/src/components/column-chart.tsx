'use client';

import { type KeyboardEvent, useId, useState } from 'react';
import { axisNumber, decimalText, labelStep, niceTicks } from '../lib/analysis';
import { formatSigned } from './drawer';

export interface ChartColumn {
  /** Under the column. Long axes show every few only. */
  tick: string;
  /** Names the column in its tooltip. */
  label: string;
  /** One value per series, in rupees or as a number. */
  values: number[];
  /** More lines for the tooltip, such as "12 bills". */
  notes?: string[];
}

export interface ChartSeries {
  name: string;
  /** The chart colour: slot 1 for the first series, 2 for the second. */
  slot: 1 | 2;
}

/**
 * A column chart, one column per bucket with a bar per series, on one axis
 * that always includes zero. Point at a column, or focus the chart and use
 * the arrow keys, to read its figures. Every chart has a table twin on the
 * page, so nothing is only in the tooltip.
 */
export function ColumnChart({
  title,
  series,
  columns,
  kind,
  highlight,
}: {
  /** What the chart shows, for screen readers. */
  title: string;
  series: ChartSeries[];
  columns: ChartColumn[];
  kind: 'money' | 'number';
  /** The column to label with its value: the one the chart is about. */
  highlight?: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const readout = useId();

  const values = columns.flatMap((column) => column.values);
  const ticks = niceTicks(Math.min(0, ...values), Math.max(0, ...values), {
    whole: kind === 'number',
  });
  const low = ticks[0] ?? 0;
  const high = ticks.at(-1) ?? 1;
  const span = high - low || 1;
  const largest = Math.max(...ticks.map((tick) => Math.abs(tick)));
  /** Height from the bottom of the plot, in %. */
  const level = (value: number) => ((value - low) / span) * 100;
  const zero = level(0);
  const format = (value: number) =>
    kind === 'money' ? formatSigned(value.toFixed(2)) : decimalText(value);
  const step = labelStep(columns.length);

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = columns.length - 1;
    const next: Record<string, (current: number | null) => number> = {
      ArrowRight: (current) =>
        current === null ? 0 : Math.min(last, current + 1),
      ArrowLeft: (current) =>
        current === null ? last : Math.max(0, current - 1),
      Home: () => 0,
      End: () => last,
    };
    const to = next[event.key];
    if (!to) return;
    event.preventDefault();
    setActive(to);
  };

  const shown = active === null ? null : columns[active];
  // Beside the column, never over it: right of it in the left half of the
  // chart, left of it in the right half.
  const after = active === null || (active + 0.5) / columns.length <= 0.5;
  const edge = active === null ? 0 : after ? active + 1 : active;

  return (
    <figure className="chart">
      {series.length > 1 ? (
        <div className="chart__legend">
          {series.map((item) => (
            <span key={item.name} className="chart__key">
              <span
                className={`chart__swatch chart__swatch--${item.slot}`}
                aria-hidden="true"
              />
              {item.name}
            </span>
          ))}
        </div>
      ) : null}
      <div className="chart__frame">
        <div className="chart__axis" aria-hidden="true">
          {ticks.map((tick) => (
            <span
              key={tick}
              className="chart__tick"
              style={{ bottom: `${level(tick)}%` }}
            >
              {axisNumber(tick, largest)}
            </span>
          ))}
        </div>
        <div
          className="chart__plot"
          role="group"
          tabIndex={0}
          aria-label={`${title}. Use the arrow keys to read each column.`}
          aria-describedby={readout}
          onKeyDown={move}
          onBlur={() => setActive(null)}
          onPointerLeave={() => setActive(null)}
        >
          {ticks.map((tick) => (
            <span
              key={tick}
              className={`chart__grid${tick === 0 ? ' chart__grid--zero' : ''}`}
              style={{ bottom: `${level(tick)}%` }}
              aria-hidden="true"
            />
          ))}
          <div className="chart__columns" aria-hidden="true">
            {columns.map((column, index) => (
              <div
                key={`${column.label}-${index}`}
                className={`chart__column${index === active ? ' is-active' : ''}`}
                onPointerEnter={() => setActive(index)}
              >
                {column.values.map((value, at) => {
                  const top = Math.max(level(value), zero);
                  const bottom = Math.min(level(value), zero);
                  return (
                    <span key={series[at]?.name ?? at} className="chart__slot">
                      <span
                        className={`chart__bar chart__bar--${series[at]?.slot ?? 1}${value < 0 ? ' chart__bar--below' : ''}`}
                        style={{
                          bottom: `${bottom}%`,
                          height: `${top - bottom}%`,
                        }}
                      />
                    </span>
                  );
                })}
                {index === highlight ? (
                  <span
                    className="chart__label"
                    style={{
                      bottom: `${level(Math.max(0, ...column.values))}%`,
                    }}
                  >
                    {format(column.values[0] ?? 0)}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
          <span id={readout} className="visually-hidden" role="status">
            {shown
              ? [
                  shown.label,
                  ...series.map(
                    (item, at) =>
                      `${item.name} ${format(shown.values[at] ?? 0)}`,
                  ),
                  ...(shown.notes ?? []),
                ].join(', ')
              : ''}
          </span>
          {shown ? (
            <div
              className={`chart__tooltip chart__tooltip--${after ? 'after' : 'before'}`}
              style={{ left: `${(edge / columns.length) * 100}%` }}
              aria-hidden="true"
            >
              <span className="chart__tooltip-title">{shown.label}</span>
              {series.map((item, at) => (
                <span key={item.name} className="chart__tooltip-row">
                  <span
                    className={`chart__line chart__line--${item.slot}`}
                    aria-hidden="true"
                  />
                  <strong>{format(shown.values[at] ?? 0)}</strong>
                  <span className="muted">{item.name}</span>
                </span>
              ))}
              {shown.notes?.map((note) => (
                <span key={note} className="chart__tooltip-note muted">
                  {note}
                </span>
              ))}
            </div>
          ) : null}
        </div>
        <div className="chart__ticks" aria-hidden="true">
          {columns.map((column, index) => (
            <span key={`${column.label}-${index}`}>
              {index % step === 0 ? column.tick : ''}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}
