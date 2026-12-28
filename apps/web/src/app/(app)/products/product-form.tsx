'use client';

import {
  PRODUCT_UNIT_LABELS,
  PRODUCT_UNITS,
  type ProductSummary,
  type ProductUnit,
} from '@kyndex-pos/shared-contracts';
import { useActionState, useState } from 'react';
import {
  Field,
  type FormState,
  FormMessages,
  initialFormState,
  SubmitButton,
} from '../../../components/form';
import { NEW_CATEGORY } from '../../../lib/products';
import { singlishToSinhala } from '../../../lib/singlish';

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/** "1250.00" → "1250", "2.500" → "2.5", so edit fields show what people type. */
export function plain(value: string | null | undefined): string | undefined {
  if (value === null || value === undefined) return undefined;
  return String(Number(value));
}

function Select({
  label,
  name,
  value,
  onChange,
  defaultValue,
  error,
  hint,
  children,
}: {
  label: string;
  name: string;
  value?: string;
  onChange?: (value: string) => void;
  defaultValue?: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  const id = `field-${name}`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        name={name}
        className="select"
        value={value}
        defaultValue={value === undefined ? defaultValue : undefined}
        onChange={
          onChange ? (event) => onChange(event.target.value) : undefined
        }
        aria-invalid={error ? true : undefined}
        aria-describedby={
          error ? `${id}-error` : hint ? `${id}-hint` : undefined
        }
      >
        {children}
      </select>
      {error ? (
        <span id={`${id}-error`} className="field__error">
          {error}
        </span>
      ) : hint ? (
        <span id={`${id}-hint`} className="field__hint">
          {hint}
        </span>
      ) : null}
    </div>
  );
}

/** Profit per unit at our price, as a hint under the price fields. */
export function marginHint(
  buying: string,
  selling: string,
): string | undefined {
  const cost = Number(buying.replace(/,/g, ''));
  const price = Number(selling.replace(/,/g, ''));
  if (!buying || !selling || !Number.isFinite(cost) || !Number.isFinite(price))
    return undefined;
  const profit = price - cost;
  const percent = cost > 0 ? ` (${((profit / cost) * 100).toFixed(1)}%)` : '';
  return profit < 0
    ? `Loss of Rs ${Math.abs(profit).toFixed(2)} per unit at our price`
    : `Profit Rs ${profit.toFixed(2)} per unit${percent}`;
}

/** Singlish shown with what it gives, in the guide under the Sinhala name. */
const SINGLISH_EXAMPLES = [
  'seeni',
  'thei',
  'luNu',
  'maaLu',
  'kaDala',
  'amba',
  'kaxkux',
];

/** How Singlish is written in Sinhala letters: the rules in lib/singlish. */
function SinglishGuide() {
  return (
    <details className="singlish-guide">
      <summary>How to type in Singlish</summary>
      <dl>
        <dt>Long vowels</dt>
        <dd>aa ා, ee ී, oo ූ, ei ේ, oe ෝ, ae ැ, aee ෑ</dd>
        <dt>Capitals</dt>
        <dd>N ණ, L ළ, D ඩ, Sh ෂ. Other capitals are read as small letters.</dd>
        <dt>Other letters</dt>
        <dd>t ට, th ත, d ද, sh ශ, ng ඟ, mb ඹ, nnd ඳ, x ං</dd>
        <dt>Kept as typed</dt>
        <dd>
          Sizes such as 1kg, and words in double quotes:{' '}
          <code>{'"Anchor" kiripiti'}</code> gives{' '}
          {singlishToSinhala('"Anchor" kiripiti')}
        </dd>
        <dt>Examples</dt>
        <dd className="singlish-guide__examples">
          {SINGLISH_EXAMPLES.map((example) => (
            <span key={example}>
              <code>{example}</code> {singlishToSinhala(example)}
            </span>
          ))}
        </dd>
      </dl>
    </details>
  );
}

/** Adds or edits a product. Starting stock is only asked for when adding. */
export function ProductForm({
  action,
  categories,
  product,
  shopId,
  submitLabel,
  pendingLabel,
}: {
  action: Action;
  categories: { id: string; name: string }[];
  /** The product being edited. Left out when adding. */
  product?: ProductSummary;
  /** Super admins: the shop a new product is added to. */
  shopId?: string;
  submitLabel: string;
  pendingLabel: string;
}) {
  // React resets a form after each submit, but a controlled <select> keeps its
  // stale DOM value. Re-creating the form after each result shows every field
  // with its submitted (or saved) value again.
  const [round, setRound] = useState(0);
  const [state, formAction] = useActionState(
    async (prev: FormState, formData: FormData) => {
      const result = await action(prev, formData);
      setRound((value) => value + 1);
      return result;
    },
    initialFormState,
  );
  const errors = state.fieldErrors ?? {};
  const values = state.values ?? {};
  const initial = (field: string, fallback?: string | null) =>
    values[field] ?? fallback ?? undefined;

  const [category, setCategory] = useState(
    initial('categoryId', product?.category?.id) ?? '',
  );
  const [unit, setUnit] = useState<ProductUnit>(
    (initial('unit', product?.unit) as ProductUnit | undefined) ?? 'pcs',
  );
  const [buying, setBuying] = useState(
    initial('buyingPrice', plain(product?.buyingPrice)) ?? '',
  );
  const [selling, setSelling] = useState(
    initial('sellingPrice', plain(product?.sellingPrice)) ?? '',
  );
  const margin = marginHint(buying, selling);
  /** Typed in Singlish: writes the Sinhala name, which can still be edited. */
  const [singlish, setSinglish] = useState('');
  const [sinhala, setSinhala] = useState(
    initial('sinhalaName', product?.sinhalaName) ?? '',
  );

  return (
    <form key={round} action={formAction} className="form" noValidate>
      <FormMessages state={state} />
      {shopId ? <input type="hidden" name="shopId" value={shopId} /> : null}

      <Field
        label="Product name"
        name="name"
        required
        autoComplete="off"
        defaultValue={initial('name', product?.name)}
        error={errors['name']}
      />
      <div className="form-grid form-grid--2">
        <Field
          label="Singlish (optional)"
          name="singlish"
          autoComplete="off"
          spellCheck={false}
          placeholder="seeni 1kg"
          value={singlish}
          onChange={(event) => {
            setSinglish(event.target.value);
            setSinhala(singlishToSinhala(event.target.value));
          }}
          hint="Type the Sinhala name in English letters. It is written in Sinhala as you type."
        />
        <Field
          label="Sinhala name (optional)"
          name="sinhalaName"
          lang="si"
          autoComplete="off"
          value={sinhala}
          onChange={(event) => setSinhala(event.target.value)}
          error={errors['sinhalaName']}
          hint="Printed on bills in place of the name. Correct any letter here."
        />
      </div>
      <SinglishGuide />
      <div className="form-grid form-grid--2">
        <Field
          label="Barcode (optional)"
          name="barcode"
          autoComplete="off"
          spellCheck={false}
          defaultValue={initial('barcode', product?.barcode)}
          error={errors['barcode']}
          hint="Scan it or type it. Leave empty if the item has none."
        />
        <Select
          label="Unit"
          name="unit"
          value={unit}
          onChange={(value) => setUnit(value as ProductUnit)}
          error={errors['unit']}
          hint="How the item is counted and sold."
        >
          {PRODUCT_UNITS.map((option) => (
            <option key={option} value={option}>
              {PRODUCT_UNIT_LABELS[option]}
            </option>
          ))}
        </Select>
        <Select
          label="Category"
          name="categoryId"
          value={category}
          onChange={setCategory}
          error={errors['categoryId']}
        >
          <option value="">No category</option>
          {categories.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
          <option value={NEW_CATEGORY}>+ Add a new category…</option>
        </Select>
        {category === NEW_CATEGORY ? (
          <Field
            label="New category name"
            name="newCategoryName"
            required
            autoComplete="off"
            defaultValue={initial('newCategoryName')}
            error={errors['newCategoryName']}
          />
        ) : null}
        <Field
          label="Supplier (optional)"
          name="supplierName"
          autoComplete="off"
          defaultValue={initial('supplierName', product?.supplierName)}
          error={errors['supplierName']}
        />
      </div>

      <h2 className="form__section">Prices (Rs)</h2>
      <div className="form-grid form-grid--4">
        <Field
          label="Buying price"
          name="buyingPrice"
          inputMode="decimal"
          required
          autoComplete="off"
          value={buying}
          onChange={(event) => setBuying(event.target.value)}
          error={errors['buyingPrice']}
          hint="What you pay the supplier."
        />
        <Field
          label="Wholesale price"
          name="wholesalePrice"
          inputMode="decimal"
          required
          autoComplete="off"
          defaultValue={initial(
            'wholesalePrice',
            plain(product?.wholesalePrice),
          )}
          error={errors['wholesalePrice']}
        />
        <Field
          label="Retail price (MRP)"
          name="retailPrice"
          inputMode="decimal"
          required
          autoComplete="off"
          defaultValue={initial('retailPrice', plain(product?.retailPrice))}
          error={errors['retailPrice']}
          hint="The marked price on the item."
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
          hint={margin ?? 'What we charge at the till. Not above the MRP.'}
        />
      </div>

      {product && Number(product.stockQuantity) > 0 ? (
        <label className="checkbox">
          <input
            type="checkbox"
            name="applyPricesToStock"
            defaultChecked={
              state.values ? values['applyPricesToStock'] === 'on' : true
            }
          />
          <span>
            Use changed prices for the stock on hand too
            <small>
              {product.stockPriceRange &&
              product.stockPriceRange.min !== product.stockPriceRange.max
                ? 'The stock on hand is at more than one price. Ticked, every batch in stock gets the changed prices. '
                : ''}
              Untick to keep each batch at the prices it came with: only stock
              received from now on gets the new prices.
            </small>
          </span>
        </label>
      ) : null}

      <h2 className="form__section">Stock</h2>
      <div className="form-grid form-grid--4">
        {product ? null : (
          <Field
            label={`Starting stock (${unit})`}
            name="startingStock"
            inputMode="decimal"
            autoComplete="off"
            defaultValue={initial('startingStock')}
            placeholder="0"
            error={errors['startingStock']}
            hint="How many you have now, at these prices. Becomes batch 1."
          />
        )}
        <Field
          label={`Reorder level (${unit}, optional)`}
          name="reorderLevel"
          inputMode="decimal"
          autoComplete="off"
          defaultValue={initial('reorderLevel', plain(product?.reorderLevel))}
          error={errors['reorderLevel']}
          hint="Stock alerts show the product as low when its stock falls to this or below."
        />
      </div>

      <div className="row">
        <SubmitButton pendingLabel={pendingLabel}>{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
