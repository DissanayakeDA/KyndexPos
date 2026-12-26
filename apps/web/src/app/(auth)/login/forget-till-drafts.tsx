'use client';

import { useEffect } from 'react';
import { forgetGrnDrafts } from '../../../lib/grn-draft';
import { forgetTillDrafts } from '../../../lib/till-draft';

/**
 * After signing out, forgets any bill or GRN kept in this tab, so the next
 * person on the till does not find it. When a session runs out instead, they
 * stay for the same person to finish after signing in again.
 */
export function ForgetTillDrafts() {
  useEffect(() => {
    forgetTillDrafts();
    try {
      forgetGrnDrafts(window.sessionStorage);
    } catch {
      // Storage can be turned off in the browser.
    }
  }, []);
  return null;
}
