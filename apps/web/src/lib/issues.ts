/**
 * Zod issues as `{ "lines.0.quantity": message }`, the first message per field.
 * For Client Components: `zodFieldErrors` in `./forms` is for the server only.
 */
export function issueMap(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.map(String).join('.') || 'form';
    errors[key] ??= issue.message;
  }
  return errors;
}
