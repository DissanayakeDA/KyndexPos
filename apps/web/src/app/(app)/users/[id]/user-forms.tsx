'use client';

import { useActionState } from 'react';
import {
  PASSWORD_POLICY_HINT,
  type Permission,
  type Role,
} from '@kyndex-pos/shared-contracts';
import {
  Field,
  FormMessages,
  initialFormState,
  SubmitButton,
} from '../../../../components/form';
import { PermissionCheckboxes } from '../../../../components/permission-checkboxes';
import {
  renameUserAction,
  resetUserPasswordAction,
  setUserPermissionsAction,
  setUserStatusAction,
} from '../actions';

export function RenameUserForm({
  userId,
  fullName,
}: {
  userId: string;
  fullName: string;
}) {
  const [state, formAction] = useActionState(
    renameUserAction.bind(null, userId),
    initialFormState,
  );
  return (
    <form action={formAction} className="form">
      <FormMessages state={state} />
      <Field
        label="Full name"
        name="fullName"
        defaultValue={fullName}
        required
        error={state.fieldErrors?.['fullName']}
      />
      <div className="row">
        <SubmitButton variant="secondary" pendingLabel="Saving…">
          Save name
        </SubmitButton>
      </div>
    </form>
  );
}

export function UserPermissionsForm({
  userId,
  role,
  granted,
}: {
  userId: string;
  role: Role;
  granted: Permission[];
}) {
  const [state, formAction] = useActionState(
    setUserPermissionsAction.bind(null, userId),
    initialFormState,
  );
  return (
    <form action={formAction} className="form">
      <FormMessages state={state} />
      <PermissionCheckboxes role={role} granted={granted} />
      <div className="row">
        <SubmitButton pendingLabel="Saving…">Save permissions</SubmitButton>
      </div>
    </form>
  );
}

export function UserStatusForm({
  userId,
  disabled,
}: {
  userId: string;
  disabled: boolean;
}) {
  const next = disabled ? 'active' : 'disabled';
  const [state, formAction] = useActionState(
    setUserStatusAction.bind(null, userId),
    initialFormState,
  );
  return (
    <form
      action={formAction}
      className="form"
      onSubmit={(event) => {
        if (
          next === 'disabled' &&
          !window.confirm(
            'Disable this account? The user is signed out on every device.',
          )
        ) {
          event.preventDefault();
        }
      }}
    >
      <FormMessages state={state} />
      <input type="hidden" name="status" value={next} />
      <p className="muted">
        {disabled
          ? 'This account is disabled. The user cannot sign in until you enable it.'
          : 'Disabling blocks sign-in immediately and signs the user out on every device.'}
      </p>
      <div className="row">
        <SubmitButton
          variant={disabled ? 'primary' : 'danger'}
          pendingLabel="Saving…"
        >
          {disabled ? 'Enable account' : 'Disable account'}
        </SubmitButton>
      </div>
    </form>
  );
}

export function ResetUserPasswordForm({
  userId,
  hasEmail,
}: {
  userId: string;
  hasEmail: boolean;
}) {
  const [state, formAction] = useActionState(
    resetUserPasswordAction.bind(null, userId),
    initialFormState,
  );
  return (
    <form action={formAction} className="form">
      <FormMessages state={state} />
      {hasEmail ? (
        <p className="muted">
          We email the user a code to choose a new password, and sign them out
          everywhere. You can also set a temporary password instead.
        </p>
      ) : (
        <p className="muted">
          This user has no email address. Set a temporary password and give it
          to them in person.
        </p>
      )}
      <Field
        label={
          hasEmail ? 'Temporary password (optional)' : 'Temporary password'
        }
        name="temporaryPassword"
        type="password"
        autoComplete="new-password"
        required={!hasEmail}
        hint={PASSWORD_POLICY_HINT}
        error={state.fieldErrors?.['temporaryPassword']}
      />
      <div className="row">
        <SubmitButton variant="secondary" pendingLabel="Resetting…">
          Reset password
        </SubmitButton>
      </div>
    </form>
  );
}
