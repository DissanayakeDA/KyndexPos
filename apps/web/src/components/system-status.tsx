import type { ReadinessResult } from '../lib/api/health';

type Tone = 'ok' | 'down';

interface StatusRow {
  label: string;
  tone: Tone;
  value: string;
  detail?: string;
}

function toRows(result: ReadinessResult): StatusRow[] {
  if (!result.reachable) {
    return [
      { label: 'API', tone: 'down', value: 'Offline', detail: result.reason },
      {
        label: 'Database',
        tone: 'down',
        value: 'Unknown',
        detail: 'Needs the API',
      },
    ];
  }

  const database = result.health.details['database'];
  const latency =
    typeof database?.['latencyMs'] === 'number'
      ? `${database['latencyMs']} ms`
      : undefined;

  return [
    { label: 'API', tone: 'ok', value: 'Online' },
    database?.status === 'up'
      ? { label: 'Database', tone: 'ok', value: 'Connected', detail: latency }
      : { label: 'Database', tone: 'down', value: 'Unreachable' },
  ];
}

export function SystemStatus({ result }: { result: ReadinessResult }) {
  const rows = toRows(result);
  const allOk = rows.every((row) => row.tone === 'ok');

  return (
    <section className="status-card" aria-labelledby="system-status-heading">
      <header className="status-card__header">
        <h2 id="system-status-heading">System status</h2>
        <span className={`pill pill--${allOk ? 'ok' : 'down'}`}>
          {allOk ? 'All systems operational' : 'Attention needed'}
        </span>
      </header>
      <ul className="status-list">
        {rows.map((row) => (
          <li key={row.label} className="status-list__row">
            <span className={`dot dot--${row.tone}`} aria-hidden="true" />
            <span className="status-list__label">{row.label}</span>
            <span className="status-list__value">
              {row.value}
              {row.detail ? <small> · {row.detail}</small> : null}
            </span>
          </li>
        ))}
      </ul>
      <footer className="status-card__footer">
        Checked{' '}
        <time dateTime={result.checkedAt}>
          {result.checkedAt.replace('T', ' ').slice(0, 19)} UTC
        </time>
      </footer>
    </section>
  );
}
