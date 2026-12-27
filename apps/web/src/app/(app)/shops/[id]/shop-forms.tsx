'use client';

import { useActionState } from 'react';
import type { ShopStatus } from '@kyndex-pos/shared-contracts';
import {
  Field,
  FormMessages,
  initialFormState,
  SubmitButton,
} from '../../../../components/form';
import { updateShopAction } from '../actions';

export function RenameShopForm({
  shopId,
  name,
}: {
  shopId: string;
  name: string;
}) {
  const [state, formAction] = useActionState(
    updateShopAction.bind(null, shopId),
    initialFormState,
  );
  return (
    <form action={formAction} className="form">
      <FormMessages state={state} />
      <Field
        label="Shop name"
        name="name"
        defaultValue={name}
        required
        error={state.fieldErrors?.['name']}
      />
      <div className="row">
        <SubmitButton variant="secondary" pendingLabel="Saving…">
          Save name
        </SubmitButton>
      </div>
    </form>
  );
}

export function ShopStatusForm({
  shopId,
  status,
}: {
  shopId: string;
  status: ShopStatus;
}) {
  const next: ShopStatus = status === 'active' ? 'suspended' : 'active';
  const [state, formAction] = useActionState(
    updateShopAction.bind(null, shopId),
    initialFormState,
  );
  return (
    <form
      action={formAction}
      className="form"
      onSubmit={(event) => {
        if (
          next === 'suspended' &&
          !window.confirm(
            'Suspend this shop? None of its staff will be able to sign in.',
          )
        ) {
          event.preventDefault();
        }
      }}
    >
      <FormMessages state={state} />
      <input type="hidden" name="status" value={next} />
      <p className="muted">
        {status === 'active'
          ? 'Suspending blocks sign-in for every admin and cashier of this shop within a minute.'
          : 'This shop is suspended. Its staff cannot sign in until you reactivate it.'}
      </p>
      <div className="row">
        <SubmitButton
          variant={next === 'suspended' ? 'danger' : 'primary'}
          pendingLabel="Saving…"
        >
          {next === 'suspended' ? 'Suspend shop' : 'Reactivate shop'}
        </SubmitButton>
      </div>
    </form>
  );
}
