'use client';

import { type ReactNode, useActionState, useState } from 'react';
import {
  adjustmentReasonsFor,
  type ProductUnit,
  STOCK_ADJUSTMENT_REASON_LABELS,
  type StockAdjustmentDirection,
  type StockBatch,
} from '@kyndex-pos/shared-contracts';
import {
  Field,
  type FormState,
  FormMessages,
  initialFormState,
  SubmitButton,
} from '../../../components/form';
import { marginHint, plain } from './product-form';

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/**
 * A form that is re-created after each result. React resets forms after a
 * submit, and re-creating them shows every field with its submitted value.
 */
function useRemountingAction(action: Action) {
  const [round, setRound] = useState(0);
  const [state, formAction] = useActionState(
    async (prev: FormState, formData: FormData) => {
      const result = await action(prev, formData);
      setRound((value) => value + 1);
      return result;
    },
    initialFormState,
  );
  return { round, state, formAction };
}

/** Prices and details of a batch, shown when receiving or correcting one. */
export interface BatchDefaults {
  lotNumber?: string | null;
  supplierName?: string | null;
  manufacturedDate?: string | null;
  expiryDate?: string | null;
  /** Null when the person may not see cost prices: they type it from the invoice. */
  buyingPrice: string | null;
  wholesalePrice: string;
  retailPrice: string;
  sellingPrice: string;
}

function BatchFields({
  defaults,
  state,
  hideCost = false,
  children,
}: {
  defaults: BatchDefaults;
  state: FormState;
  /** Leave the buying price out, so it is kept as it is. */
  hideCost?: boolean;
  /** Fields shown before the details, such as the quantity. */
  children?: ReactNode;
}) {
  const errors = state.fieldErrors ?? {};
  const values = state.values ?? {};
  const initial = (field: string, fallback?: string | null) =>
    values[field] ?? fallback ?? undefined;
  const [buying, setBuying] = useState(
    initial('buyingPrice', plain(defaults.buyingPrice)) ?? '',
  );
  const [selling, setSelling] = useState(
    initial('sellingPrice', plain(defaults.sellingPrice)) ?? '',
  );

  return (
    <>
      {children ? (
        <div className="form-grid form-grid--2">{children}</div>
      ) : null}
      <div className="form-grid form-grid--2">
        <Field
          label="Supplier (optional)"
          name="supplierName"
          autoComplete="off"
          defaultValue={initial('supplierName', defaults.supplierName)}
          error={errors['supplierName']}
        />
        <Field
          label="Supplier's batch number (optional)"
          name="lotNumber"
          autoComplete="off"
          spellCheck={false}
          defaultValue={initial('lotNumber', defaults.lotNumber)}
          error={errors['lotNumber']}
          hint="The batch or lot number printed on the goods."
        />
        <Field
          label="Manufacture date (optional)"
          name="manufacturedDate"
          type="date"
          defaultValue={initial('manufacturedDate', defaults.manufacturedDate)}
          error={errors['manufacturedDate']}
        />
        <Field
          label="Expiry date (optional)"
          name="expiryDate"
          type="date"
          defaultValue={initial('expiryDate', defaults.expiryDate)}
          error={errors['expiryDate']}
          hint="Leave empty for goods that do not expire."
        />
      </div>

      <h2 className="form__section">Prices of this batch (Rs)</h2>
      <div className="form-grid form-grid--4">
        {hideCost ? null : (
          <Field
            label="Buying price"
            name="buyingPrice"
            inputMode="decimal"
            required
            autoComplete="off"
            value={buying}
            onChange={(event) => setBuying(event.target.value)}
            error={errors['buyingPrice']}
            hint={
              defaults.buyingPrice === null
                ? 'From the supplier’s invoice.'
                : 'What you paid per unit.'
            }
          />
        )}
        <Field
          label="Wholesale price"
          name="wholesalePrice"
          inputMode="decimal"
          required
          autoComplete="off"
          defaultValue={initial(
            'wholesalePrice',
            plain(defaults.wholesalePrice),
          )}
          error={errors['wholesalePrice']}
        />
        <Field
          label="Retail price (MRP)"
          name="retailPrice"
          inputMode="decimal"
          required
          autoComplete="off"
          defaultValue={initial('retailPrice', plain(defaults.retailPrice))}
          error={errors['retailPrice']}
          hint="The price printed on this batch."
        />
        <Field
          label="Our price"
          name="sellingPrice"
          inputMode="decimal"
          required
          autoComplete="off"
          value={selling}
          onChange={(event) => setSelling(event.target.value)}
          error={errors['sellingPrice']}
          hint={
            (defaults.buyingPrice !== null && marginHint(buying, selling)) ||
            'What this batch sells for at the till.'
          }
        />
      </div>
    </>
  );
}

/** Receives a delivery. The fields start with the product's current prices. */
export function ReceiveStockForm({
  action,
  unit,
  defaults,
}: {
  action: Action;
  unit: ProductUnit;
  defaults: BatchDefaults;
}) {
  const { round, state, formAction } = useRemountingAction(action);
  const errors = state.fieldErrors ?? {};
  return (
    <form key={round} action={formAction} className="form" noValidate>
      <FormMessages state={state} />
      <BatchFields defaults={defaults} state={state}>
        <Field
          label={`Quantity received (${unit})`}
          name="quantity"
          inputMode="decimal"
          required
          autoComplete="off"
          autoFocus
          defaultValue={state.values?.['quantity']}
          error={errors['quantity']}
        />
      </BatchFields>
      <Note state={state} />
      <p className="muted" style={{ fontSize: 13 }}>
        These prices also become the product’s current prices. Stock already on
        hand keeps the prices it came with.
      </p>
      <div className="row">
        <SubmitButton pendingLabel="Saving…">Receive stock</SubmitButton>
      </div>
    </form>
  );
}

/** Corrects a batch's details. */
export function EditBatchForm({
  action,
  defaults,
  isNewest,
}: {
  action: Action;
  defaults: BatchDefaults;
  /** The newest batch's prices are the product's current prices. */
  isNewest: boolean;
}) {
  const { round, state, formAction } = useRemountingAction(action);
  return (
    <form key={round} action={formAction} className="form" noValidate>
      <FormMessages state={state} />
      <BatchFields
        defaults={defaults}
        state={state}
        hideCost={defaults.buyingPrice === null}
      />
      {isNewest ? (
        <p className="muted" style={{ fontSize: 13 }}>
          This is the newest batch, so changed prices also become the product’s
          current prices.
        </p>
      ) : null}
      <div className="row">
        <SubmitButton pendingLabel="Saving…">Save batch</SubmitButton>
      </div>
    </form>
  );
}

function Note({ state, required }: { state: FormState; required?: boolean }) {
  const error = state.fieldErrors?.['note'];
  return (
    <div className="field">
      <label htmlFor="field-note">
        {required ? 'Note' : 'Note (optional)'}
      </label>
      <textarea
        id="field-note"
        name="note"
        className="input"
        rows={2}
        maxLength={500}
        defaultValue={state.values?.['note']}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? 'field-note-error' : undefined}
      />
      {error ? (
        <span id="field-note-error" className="field__error">
          {error}
        </span>
      ) : null}
    </div>
  );
}

/** Adds stock to a batch or takes it away, with a reason. */
export function AdjustStockForm({
  action,
  unit,
  batches,
  batchId,
}: {
  action: Action;
  unit: ProductUnit;
  batches: Pick<
    StockBatch,
    'id' | 'number' | 'code' | 'quantityOnHand' | 'sellingPrice'
  >[];
  /** The batch to start with. */
  batchId?: string;
}) {
  const { round, state, formAction } = useRemountingAction(action);
  return (
    <AdjustFields
      key={round}
      formAction={formAction}
      state={state}
      unit={unit}
      batches={batches}
      batchId={batchId}
    />
  );
}

function AdjustFields({
  formAction,
  state,
  unit,
  batches,
  batchId,
}: {
  formAction: (formData: FormData) => void;
  state: FormState;
  unit: ProductUnit;
  batches: Pick<
    StockBatch,
    'id' | 'number' | 'code' | 'quantityOnHand' | 'sellingPrice'
  >[];
  batchId?: string;
}) {
  const errors = state.fieldErrors ?? {};
  const values = state.values ?? {};
  const [selected, setSelected] = useState(
    values['batchId'] ?? batchId ?? batches[0]?.id ?? '',
  );
  const [direction, setDirection] = useState<StockAdjustmentDirection>(
    (values['direction'] as StockAdjustmentDirection | undefined) ?? 'decrease',
  );
  const reasons = adjustmentReasonsFor(direction);
  const [reason, setReason] = useState(
    values['reason'] ?? (direction === 'decrease' ? 'damaged' : reasons[0]),
  );
  const [quantity, setQuantity] = useState(values['quantity'] ?? '');

  const batch = batches.find((candidate) => candidate.id === selected);
  const onHand = Number(batch?.quantityOnHand ?? 0);
  const amount = Number(quantity.replace(/,/g, ''));
  const after =
    quantity && Number.isFinite(amount)
      ? onHand + (direction === 'decrease' ? -amount : amount)
      : null;

  function chooseDirection(next: StockAdjustmentDirection) {
    setDirection(next);
    if (!adjustmentReasonsFor(next).includes(reason as never))
      setReason(adjustmentReasonsFor(next)[0] ?? '');
  }

  return (
    <form action={formAction} className="form" noValidate>
      <FormMessages state={state} />

      <div className="field">
        <label htmlFor="field-batchId">Batch</label>
        <select
          id="field-batchId"
          name="batchId"
          className="select"
          value={selected}
          onChange={(event) => setSelected(event.target.value)}
          aria-invalid={errors['batchId'] ? true : undefined}
        >
          {batches.map((option) => (
            <option key={option.id} value={option.id}>
              Batch {option.number}
              {option.code ? ` (${option.code})` : ''} —{' '}
              {Number(option.quantityOnHand)} {unit} at Rs{' '}
              {Number(option.sellingPrice).toFixed(2)}
            </option>
          ))}
        </select>
        {errors['batchId'] ? (
          <span className="field__error">{errors['batchId']}</span>
        ) : null}
      </div>

      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="field__label" style={{ marginBottom: 6 }}>
          Change
        </legend>
        <div className="choice-row">
          <label className="checkbox">
            <input
              type="radio"
              name="direction"
              value="decrease"
              checked={direction === 'decrease'}
              onChange={() => chooseDirection('decrease')}
            />
            <span>
              Remove stock
              <small>Damaged, expired, lost, returned or miscounted.</small>
            </span>
          </label>
          <label className="checkbox">
            <input
              type="radio"
              name="direction"
              value="increase"
              checked={direction === 'increase'}
              onChange={() => chooseDirection('increase')}
            />
            <span>
              Add stock
              <small>The count found more than the system shows.</small>
            </span>
          </label>
        </div>
      </fieldset>

      <div className="form-grid form-grid--2">
        <Field
          label={`Quantity (${unit})`}
          name="quantity"
          inputMode="decimal"
          required
          autoComplete="off"
          value={quantity}
          onChange={(event) => setQuantity(event.target.value)}
          error={errors['quantity']}
          hint={
            after === null
              ? `${onHand} ${unit} in this batch now.`
              : after < 0
                ? `Only ${onHand} ${unit} in this batch.`
                : `${onHand} → ${Number(after.toFixed(3))} ${unit} in this batch.`
          }
        />
        <div className="field">
          <label htmlFor="field-reason">Reason</label>
          <select
            id="field-reason"
            name="reason"
            className="select"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            aria-invalid={errors['reason'] ? true : undefined}
          >
            {reasons.map((option) => (
              <option key={option} value={option}>
                {STOCK_ADJUSTMENT_REASON_LABELS[option]}
              </option>
            ))}
          </select>
          {errors['reason'] ? (
            <span className="field__error">{errors['reason']}</span>
          ) : null}
        </div>
      </div>

      <Note state={state} required={reason === 'other'} />

      <div className="row">
        <SubmitButton
          variant={direction === 'decrease' ? 'danger' : 'primary'}
          pendingLabel="Saving…"
        >
          {direction === 'decrease' ? 'Remove stock' : 'Add stock'}
        </SubmitButton>
      </div>
    </form>
  );
}
