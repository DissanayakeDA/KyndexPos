import { render, screen } from '@testing-library/react';
import { SystemStatus } from '../src/components/system-status';

const checkedAt = '2026-01-01T10:00:00.000Z';

describe('SystemStatus', () => {
  it('shows a healthy API and database', () => {
    render(
      <SystemStatus
        result={{
          reachable: true,
          checkedAt,
          health: {
            status: 'ok',
            details: { database: { status: 'up', latencyMs: 14 } },
          },
        }}
      />,
    );

    expect(screen.getByText('All systems operational')).toBeTruthy();
    expect(screen.getByText('Connected')).toBeTruthy();
    expect(screen.getByText(/14 ms/)).toBeTruthy();
  });

  it('flags a database outage reported by the API', () => {
    render(
      <SystemStatus
        result={{
          reachable: true,
          checkedAt,
          health: {
            status: 'error',
            details: {
              database: { status: 'down', message: 'Database unreachable' },
            },
          },
        }}
      />,
    );

    expect(screen.getByText('Attention needed')).toBeTruthy();
    expect(screen.getByText('Online')).toBeTruthy();
    expect(screen.getByText('Unreachable')).toBeTruthy();
  });

  it('shows the API as offline when it cannot be reached', () => {
    render(
      <SystemStatus
        result={{ reachable: false, reason: 'API is not reachable', checkedAt }}
      />,
    );

    expect(screen.getByText('Offline')).toBeTruthy();
    expect(screen.getByText(/API is not reachable/)).toBeTruthy();
  });
});
