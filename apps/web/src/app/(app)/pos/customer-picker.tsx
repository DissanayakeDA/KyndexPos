'use client';

import { IconUserPlus, IconX } from '@tabler/icons-react';
import { useEffect, useState, useTransition } from 'react';
import { type Customer, toCents } from '@kyndex-pos/shared-contracts';
import { formatMoney } from '../../../components/ui';
import { quickAddCustomerAction, searchCustomersAction } from './actions';

/** Picks the bill's customer, or adds one. Needed for credit and partial payments. */
export function CustomerPicker({
  customer,
  onChange,
  canAdd,
  error,
}: {
  customer: Customer | null;
  onChange: (customer: Customer | null) => void;
  canAdd: boolean;
  error?: string;
}) {
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<Customer[]>([]);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ name: '', phone: '' });
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      void searchCustomersAction(search).then((result) => {
        if (result.ok) setResults(result.data);
      });
    }, 200);
    return () => clearTimeout(timer);
  }, [search, open]);

  if (customer) {
    const owes = toCents(customer.balance) > 0;
    return (
      <div className="till-customer">
        <div>
          <div className="till-customer__name">{customer.name}</div>
          <div className="muted till-customer__sub">
            {customer.phone ?? 'No phone'}
            {owes ? (
              <>
                {' · '}
                <span className="change--out">
                  owes {formatMoney(customer.balance)}
                </span>
              </>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          className="icon-button"
          onClick={() => onChange(null)}
          aria-label="Remove customer from bill"
          title="Remove customer"
        >
          <IconX size={16} stroke={1.75} aria-hidden="true" />
        </button>
      </div>
    );
  }

  if (adding) {
    const save = () =>
      startTransition(async () => {
        const result = await quickAddCustomerAction(draft);
        if (result.ok) {
          onChange(result.data);
          setAdding(false);
          setDraft({ name: '', phone: '' });
          setProblems({});
        } else {
          setProblems({ form: result.error, ...result.fieldErrors });
        }
      });
    return (
      <div className="till-customer-form">
        <input
          className="input"
          placeholder="Customer name"
          aria-label="Customer name"
          value={draft.name}
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          aria-invalid={problems['name'] ? true : undefined}
          autoFocus
        />
        <input
          className="input"
          placeholder="Phone (optional)"
          aria-label="Phone"
          inputMode="tel"
          value={draft.phone}
          onChange={(event) =>
            setDraft({ ...draft, phone: event.target.value })
          }
          aria-invalid={problems['phone'] ? true : undefined}
          onKeyDown={(event) => {
            if (event.key === 'Enter') save();
          }}
        />
        {problems['name'] || problems['phone'] || problems['form'] ? (
          <span className="field__error">
            {problems['name'] ?? problems['phone'] ?? problems['form']}
          </span>
        ) : null}
        <div className="row">
          <button
            type="button"
            className="button"
            onClick={save}
            disabled={pending}
          >
            {pending ? 'Saving…' : 'Add customer'}
          </button>
          <button
            type="button"
            className="button button--secondary"
            onClick={() => {
              setAdding(false);
              setProblems({});
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="till-search">
      <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
        <input
          id="till-customer"
          className="input"
          placeholder="Customer: name or phone"
          aria-label="Find a customer"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          aria-invalid={error ? true : undefined}
        />
        {canAdd ? (
          <button
            type="button"
            className="icon-button till-icon-lg"
            onClick={() => {
              setAdding(true);
              setDraft({
                name: /\d/.test(search) ? '' : search,
                phone: /\d/.test(search) ? search : '',
              });
            }}
            aria-label="Add a new customer"
            title="New customer"
          >
            <IconUserPlus size={18} stroke={1.75} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {error ? <span className="field__error">{error}</span> : null}
      {open && results.length > 0 ? (
        <ul className="till-results" role="listbox" aria-label="Customers">
          {results.map((result) => (
            <li key={result.id} role="none">
              <button
                type="button"
                role="option"
                aria-selected={false}
                className="till-result"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onChange(result);
                  setSearch('');
                  setOpen(false);
                }}
              >
                <span>
                  <span className="till-result__name">{result.name}</span>
                  <span className="muted till-result__sub">
                    {result.phone ?? 'No phone'}
                  </span>
                </span>
                {toCents(result.balance) > 0 ? (
                  <span className="change--out num">
                    owes {formatMoney(result.balance)}
                  </span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
