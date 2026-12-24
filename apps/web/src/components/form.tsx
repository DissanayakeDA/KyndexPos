'use client';

import type { InputHTMLAttributes, ReactNode } from 'react';
import { useFormStatus } from 'react-dom';

/** Result of a form Server Action, used with `useActionState`. */
export interface FormState {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string>;
  /** Submitted values to put back into the form after a failed submit (never passwords). */
  values?: Record<string, string>;
}

export const initialFormState: FormState = {};

export function SubmitButton({
  children,
  pendingLabel,
  variant = 'primary',
  block = false,
}: {
  children: ReactNode;
  pendingLabel?: string;
  variant?: 'primary' | 'secondary' | 'danger' | 'success' | 'warn';
  block?: boolean;
}) {
  const { pending } = useFormStatus();
  const classes = [
    'button',
    variant !== 'primary' ? `button--${variant}` : '',
    block ? 'button--block' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button
      type="submit"
      className={classes}
      disabled={pending}
      aria-busy={pending}
    >
      {pending ? (pendingLabel ?? 'Please wait…') : children}
    </button>
  );
}

export function Field({
  label,
  name,
  error,
  hint,
  ...input
}: {
  label: string;
  name: string;
  error?: string;
  hint?: ReactNode;
} & InputHTMLAttributes<HTMLInputElement>) {
  const id = `field-${name}`;
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name={name}
        className="input"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...input}
      />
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

export function FormMessages({ state }: { state: FormState }) {
  if (state.error) {
    return (
      <div className="alert alert--error" role="alert">
        {state.error}
      </div>
    );
  }
  if (state.success) {
    return (
      <div className="alert alert--success" role="status">
        {state.success}
      </div>
    );
  }
  return null;
}
