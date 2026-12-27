/**
 * What is missing from an admin's approval before it is sent, keyed like the
 * API's errors. Empty when both the admin and a PIN of the right shape are in.
 */
export function missingApproval(
  approverId: string,
  pin: string,
): Record<string, string> {
  const missing: Record<string, string> = {};
  if (!approverId) missing['approval.approverId'] = 'Choose the admin';
  if (!/^\d{4,6}$/.test(pin))
    missing['approval.pin'] = 'The admin types their PIN';
  return missing;
}

/** The admin picked at first: the only one, if there is just one. */
export function firstApprover(
  approvers: readonly { id: string }[] | null,
): string {
  return approvers?.length === 1 ? (approvers[0]?.id ?? '') : '';
}
