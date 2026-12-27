'use server';

import {
  type EndShiftInput,
  endShiftRequestSchema,
  type Shift,
  type ShiftReport,
  type StartShiftInput,
  startShiftRequestSchema,
} from '@kyndex-pos/shared-contracts';
import { apiFetch, ApiRequestError } from '../../../lib/api/client';
import { zodFieldErrors } from '../../../lib/forms';
import type { ActionResult } from '../pos/actions';

/** A shift just ended, and its report to print: null if it could not be read. */
export interface EndedShift {
  shift: Shift;
  report: ShiftReport | null;
}

/** Starts the user's shift, with the drawer counted or the last count. */
export async function startShiftAction(
  input: StartShiftInput,
): Promise<ActionResult<Shift>> {
  const parsed = startShiftRequestSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error: 'Check the highlighted fields',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  return send(() =>
    apiFetch<Shift>('/api/v1/shifts', { method: 'POST', body: parsed.data }),
  );
}

/** Ends a shift with a count of the drawer, and reads its report to print. */
export async function endShiftAction(
  id: string,
  input: EndShiftInput,
): Promise<ActionResult<EndedShift>> {
  const parsed = endShiftRequestSchema.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error: 'Check the highlighted fields',
      fieldErrors: zodFieldErrors(parsed.error),
    };
  const ended = await send(() =>
    apiFetch<Shift>(`/api/v1/shifts/${encodeURIComponent(id)}/end`, {
      method: 'POST',
      body: parsed.data,
    }),
  );
  if (!ended.ok) return ended;
  // The shift has ended either way: a report not read now can be printed
  // from the shift's page.
  const report = await shiftReportAction(id);
  return {
    ok: true,
    data: { shift: ended.data, report: report.ok ? report.data : null },
  };
}

/** An ended shift's report, to print. */
export async function shiftReportAction(
  id: string,
): Promise<ActionResult<ShiftReport>> {
  return send(() =>
    apiFetch<ShiftReport>(`/api/v1/shifts/${encodeURIComponent(id)}/report`),
  );
}

async function send<T>(request: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await request() };
  } catch (error) {
    if (error instanceof ApiRequestError)
      return {
        ok: false,
        error: error.message,
        fieldErrors: error.fieldErrors,
      };
    throw error;
  }
}
