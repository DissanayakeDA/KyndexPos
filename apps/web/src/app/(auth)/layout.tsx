import type { ReactNode } from 'react';
import { Brand } from '../../components/ui';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="auth-shell">
      <div className="auth-card">
        <Brand />
        {children}
      </div>
    </main>
  );
}
