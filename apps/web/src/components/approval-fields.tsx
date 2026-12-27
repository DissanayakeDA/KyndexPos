'use client';

import type { RefObject } from 'react';
import type { Approver } from '@kyndex-pos/shared-contracts';
import { Alert } from './ui';

/**
 * An admin of the shop approving at the till: they pick their name and type
 * their PIN. Used when a cashier voids, refunds or moves cash without the
 * permission to do it on their own. Errors are keyed like the API's:
 * `approval.approverId` and `approval.pin`.
 */
export function ApprovalFields({
  approvers,
  approverId,
  pin,
  errors,
  pinRef,
  onApproverChange,
  onPinChange,
}: {
  approvers: readonly Approver[];
  approverId: string;
  pin: string;
  errors: Record<string, string>;
  pinRef?: RefObject<HTMLInputElement | null>;
  onApproverChange: (approverId: string) => void;
  /** Called with digits only. */
  onPinChange: (pin: string) => void;
}) {
  return (
    <fieldset className="return-approval">
      <legend>Admin approval</legend>
      {approvers.length === 0 ? (
        <Alert tone="warn">
          No admin of this shop has an approval PIN yet. An admin sets one on
          their Account page.
        </Alert>
      ) : (
        <>
          <div className="field">
            <label htmlFor="approval-admin">Admin</label>
            <select
              id="approval-admin"
              className="select"
              value={approverId}
              aria-invalid={errors['approval.approverId'] ? true : undefined}
              onChange={(event) => onApproverChange(event.target.value)}
            >
              <option value="">Choose the admin…</option>
              {approvers.map((approver) => (
                <option key={approver.id} value={approver.id}>
                  {approver.fullName}
                </option>
              ))}
            </select>
            {errors['approval.approverId'] ? (
              <span className="field__error" role="alert">
                {errors['approval.approverId']}
              </span>
            ) : null}
          </div>
          <div className="field">
            <label htmlFor="approval-pin">Admin PIN</label>
            <input
              ref={pinRef}
              id="approval-pin"
              className="input return-approval__pin"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={pin}
              aria-invalid={errors['approval.pin'] ? true : undefined}
              aria-describedby="approval-pin-hint"
              onChange={(event) =>
                onPinChange(event.target.value.replace(/\D/g, ''))
              }
            />
            {errors['approval.pin'] ? (
              <span className="field__error" role="alert">
                {errors['approval.pin']}
              </span>
            ) : null}
            <span id="approval-pin-hint" className="field__hint">
              The admin types it. It is checked once and not kept here.
            </span>
          </div>
        </>
      )}
    </fieldset>
  );
}
