'use client';

import { useEffect } from 'react';
import { forgetTillDrafts } from '../../../lib/till-draft';

/**
 * After signing out, forgets any bill kept in this tab, so the next person on
 * the till does not find it. When a session runs out instead, the bill stays
 * for the same cashier to finish after signing in again.
 */
export function ForgetTillDrafts() {
  useEffect(() => {
    forgetTillDrafts();
  }, []);
  return null;
}
