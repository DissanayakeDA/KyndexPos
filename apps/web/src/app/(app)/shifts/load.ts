import { notFound } from 'next/navigation';
import type { Shift } from '@kyndex-pos/shared-contracts';
import { apiFetch, ApiRequestError } from '../../../lib/api/client';

/** A shift the user may see: their own, or any of the shop's if they manage the drawer. */
export async function loadShift(id: string): Promise<Shift> {
  try {
    return await apiFetch<Shift>(`/api/v1/shifts/${encodeURIComponent(id)}`);
  } catch (error) {
    if (
      error instanceof ApiRequestError &&
      (error.status === 404 || error.status === 400)
    )
      notFound();
    throw error;
  }
}
