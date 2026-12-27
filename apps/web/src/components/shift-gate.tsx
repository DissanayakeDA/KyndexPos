import Link from 'next/link';
import type { TillAccess } from '../lib/shifts';

/**
 * In place of the till, or of cash in and out, for a cashier who is not on
 * their own shift. `doing` ends the sentence: "…then you can bill."
 */
export function ShiftGate({
  access,
  doing,
}: {
  access: Exclude<TillAccess, { kind: 'open' }>;
  doing: string;
}) {
  if (access.kind === 'start')
    return (
      <div className="card">
        <div className="empty shift-gate">
          <h2>Start your shift first</h2>
          <p>
            Count the cash in the drawer, then you can {doing}. At the end of
            your shift you count it again.
          </p>
          <p className="shift-gate__actions">
            <Link href="/shifts/start" className="button">
              Start shift
            </Link>
          </p>
        </div>
      </div>
    );
  const name = access.cashierName;
  return (
    <div className="card">
      <div className="empty shift-gate">
        <h2>
          {name ? `${name}’s shift is open` : 'Another cashier’s shift is open'}
        </h2>
        <p>
          {name ? `${name} or an admin needs` : 'An admin needs'} to end it.
          Then start your shift, and you can {doing}.
        </p>
      </div>
    </div>
  );
}
