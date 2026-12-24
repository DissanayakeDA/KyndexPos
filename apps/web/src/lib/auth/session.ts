import { redirect } from 'next/navigation';
import { cache } from 'react';
import {
  type CurrentUser,
  hasPermissions,
  type Permission,
} from '@kyndex-pos/shared-contracts';
import { apiFetch, ApiRequestError } from '../api/client';

/**
 * The signed-in user, loaded once per request. Redirects to the sign-in page
 * when there is no valid session (the proxy has already tried to refresh it).
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser> => {
  try {
    return await apiFetch<CurrentUser>('/api/v1/auth/me');
  } catch (error) {
    if (
      error instanceof ApiRequestError &&
      (error.status === 401 || error.status === 403)
    ) {
      const reason =
        error.status === 403 && error.code ? `?reason=${error.code}` : '';
      redirect(`/logout${reason}`);
    }
    throw error;
  }
});

export function can(user: CurrentUser, ...permissions: Permission[]): boolean {
  return hasPermissions(user.permissions, permissions);
}
