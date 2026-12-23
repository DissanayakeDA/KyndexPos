import { SystemStatus } from '../components/system-status';
import { getReadiness } from '../lib/api/health';

// Status must be checked per request, never prerendered at build time.
export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const readiness = await getReadiness();

  return (
    <main className="shell">
      <div className="brand">
        <span className="brand__mark" aria-hidden="true">
          K
        </span>
        <div>
          <h1>Kyndex POS</h1>
          <p>Retail &amp; wholesale point of sale</p>
        </div>
      </div>
      <SystemStatus result={readiness} />
    </main>
  );
}
