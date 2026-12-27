'use client';

import { useActionState, useEffect, useRef } from 'react';
import { APPROVAL_PIN_HINT } from '@kyndex-pos/shared-contracts';
import {
  Field,
  FormMessages,
  initialFormState,
  SubmitButton,
} from '../../../components/form';
import { removeApprovalPinAction, setApprovalPinAction } from './actions';

/** Sets, changes or removes the admin's approval PIN. */
export function ApprovalPinForm({ isSet }: { isSet: boolean }) {
  const [state, formAction] = useActionState(
    setApprovalPinAction,
    initialFormState,
  );
  const [removed, removeAction] = useActionState(
    removeApprovalPinAction,
    initialFormState,
  );
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.success) formRef.current?.reset();
  }, [state]);

  return (
    <div className="stack">
      <form ref={formRef} action={formAction} className="form" noValidate>
        <FormMessages state={state} />
        <div className="form-grid form-grid--2">
          <Field
            label={isSet ? 'New PIN' : 'PIN'}
            name="pin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            required
            hint={APPROVAL_PIN_HINT}
            error={state.fieldErrors?.['pin']}
          />
          <Field
            label="Repeat the PIN"
            name="confirmPin"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            required
            error={state.fieldErrors?.['confirmPin']}
          />
        </div>
        <Field
          label="Your password"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
          hint="The one you sign in with, so nobody else can set a PIN for you."
          error={state.fieldErrors?.['currentPassword']}
        />
        <div className="row">
          <SubmitButton pendingLabel="Saving…">
            {isSet ? 'Change PIN' : 'Set PIN'}
          </SubmitButton>
        </div>
      </form>
      {isSet ? (
        <form action={removeAction} className="stack">
          <FormMessages state={removed} />
          <div className="row" style={{ gap: 12, alignItems: 'center' }}>
            <SubmitButton variant="secondary" pendingLabel="Removing…">
              Remove PIN
            </SubmitButton>
            <span className="muted" style={{ fontSize: 13 }}>
              Cashiers then cannot ask you to approve.
            </span>
          </div>
        </form>
      ) : null}
    </div>
  );
}
