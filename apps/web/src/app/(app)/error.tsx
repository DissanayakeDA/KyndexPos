'use client';

import { useEffect } from 'react';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="card">
      <div className="empty">
        <h2 style={{ fontSize: 17, color: 'var(--text)', marginBottom: 6 }}>
          Something went wrong
        </h2>
        <p>
          The page could not be loaded. The server may be unavailable, so please
          try again in a moment.
        </p>
        <p style={{ marginTop: 16 }}>
          <button
            type="button"
            className="button button--secondary"
            onClick={reset}
          >
            Try again
          </button>
        </p>
      </div>
    </div>
  );
}
