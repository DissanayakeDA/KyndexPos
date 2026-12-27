import type { Metadata } from 'next';
import { SystemStatus } from '../../components/system-status';
import { Brand } from '../../components/ui';
import { getReadiness } from '../../lib/api/health';

export const metadata: Metadata = { title: 'System status' };

// Status must be checked per request, never prerendered at build time.
export const dynamic = 'force-dynamic';

/** Public health page: is the API up, and can it reach the database? */
export default async function StatusPage() {
  const readiness = await getReadiness();

  return (
    <main className="shell">
      <Brand />
      <SystemStatus result={readiness} />
    </main>
  );
}
