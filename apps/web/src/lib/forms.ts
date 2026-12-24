import type { z } from 'zod';
import type { FormState } from '../components/form';
import { ApiRequestError } from './api/client';

/** Reads string fields from FormData. Empty strings become undefined. */
export function formValues(
  formData: FormData,
  keys: readonly string[],
): Record<string, string | undefined> {
  const values: Record<string, string | undefined> = {};
  for (const key of keys) {
    const value = formData.get(key);
    values[key] =
      typeof value === 'string' && value.trim() !== '' ? value : undefined;
  }
  return values;
}

/** Turns zod issues into `{ field: message }`, first message per field. */
export function zodFieldErrors(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || 'form';
    if (!errors[key]) errors[key] = issue.message;
  }
  return errors;
}

/** Converts an error thrown while handling a form into a `FormState`. Rethrows unexpected errors. */
export function formError(
  error: unknown,
  values?: Record<string, string>,
): FormState {
  if (error instanceof ApiRequestError) {
    return { error: error.message, fieldErrors: error.fieldErrors, values };
  }
  throw error;
}

/** Keeps submitted values for re-rendering, dropping secrets. */
export function safeValues(
  values: Record<string, string | undefined>,
): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && !/password|code/i.test(key)) kept[key] = value;
  }
  return kept;
}
