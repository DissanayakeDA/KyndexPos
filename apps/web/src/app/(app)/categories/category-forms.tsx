'use client';

import { IconPencil, IconTrash } from '@tabler/icons-react';
import Link from 'next/link';
import { useActionState, useEffect, useRef, useState } from 'react';
import {
  type FormState,
  FormMessages,
  initialFormState,
  SubmitButton,
} from '../../../components/form';
import {
  createCategoryAction,
  deleteCategoryAction,
  renameCategoryAction,
} from './actions';

export function AddCategoryForm({ shopId }: { shopId?: string }) {
  const [state, formAction] = useActionState(
    createCategoryAction.bind(null, shopId),
    initialFormState,
  );
  const error = state.fieldErrors?.['name'];
  return (
    <form action={formAction} className="form" noValidate>
      <FormMessages
        state={{ ...state, error: error ? undefined : state.error }}
      />
      <div className="field">
        <label htmlFor="field-new-category">New category</label>
        <div className="inline-form">
          <div className="inline-form__grow">
            <input
              id="field-new-category"
              name="name"
              className="input"
              autoComplete="off"
              placeholder="For example: Dairy, Beverages, Stationery"
              defaultValue={error ? state.values?.['name'] : undefined}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'field-new-category-error' : undefined}
            />
            {error ? (
              <span id="field-new-category-error" className="field__error">
                {error}
              </span>
            ) : null}
          </div>
          <SubmitButton pendingLabel="Adding…">Add category</SubmitButton>
        </div>
      </div>
    </form>
  );
}

/** A table row that can switch to a rename form, and delete an unused category. */
export function CategoryRow({
  category,
  canManage,
  productsHref,
}: {
  category: { id: string; name: string; productCount: number };
  canManage: boolean;
  productsHref: string;
}) {
  const [editing, setEditing] = useState(false);
  // Close the rename form once the new name is saved.
  const [renameState, renameAction] = useActionState(
    async (prev: FormState, formData: FormData) => {
      const result = await renameCategoryAction(category.id, prev, formData);
      if (result.success) setEditing(false);
      return result;
    },
    initialFormState,
  );
  const [deleteState, deleteAction] = useActionState(
    deleteCategoryAction.bind(null, category.id),
    initialFormState,
  );
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) input.current?.focus();
  }, [editing]);

  const renameError = renameState.fieldErrors?.['name'] ?? renameState.error;

  return (
    <tr>
      <td>
        {editing ? (
          <form action={renameAction} className="inline-form" noValidate>
            <div className="inline-form__grow">
              <input
                ref={input}
                name="name"
                className="input"
                defaultValue={renameState.values?.['name'] ?? category.name}
                aria-label={`New name for ${category.name}`}
                aria-invalid={renameError ? true : undefined}
                aria-describedby={
                  renameError ? `rename-${category.id}-error` : undefined
                }
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setEditing(false);
                }}
              />
              {renameError ? (
                <span
                  id={`rename-${category.id}-error`}
                  className="field__error"
                >
                  {renameError}
                </span>
              ) : null}
            </div>
            <SubmitButton pendingLabel="Saving…">Save</SubmitButton>
            <button
              type="button"
              className="button button--secondary"
              onClick={() => setEditing(false)}
            >
              Cancel
            </button>
          </form>
        ) : (
          <span className="table__primary">{category.name}</span>
        )}
        {deleteState.error ? (
          <div className="field__error" role="alert">
            {deleteState.error}
          </div>
        ) : null}
      </td>
      <td className="num">
        <Link href={productsHref}>{category.productCount}</Link>
      </td>
      {canManage ? (
        <td className="table__actions">
          {editing ? null : (
            <>
              <button
                type="button"
                className="icon-button"
                onClick={() => setEditing(true)}
                aria-label={`Rename ${category.name}`}
                title="Rename"
              >
                <IconPencil size={16} stroke={1.75} aria-hidden="true" />
              </button>
              <form action={deleteAction}>
                <button
                  type="submit"
                  className="icon-button icon-button--danger"
                  aria-label={`Delete ${category.name}`}
                  title={
                    category.productCount > 0
                      ? 'Move its products to another category first'
                      : 'Delete'
                  }
                  disabled={category.productCount > 0}
                >
                  <IconTrash size={16} stroke={1.75} aria-hidden="true" />
                </button>
              </form>
            </>
          )}
        </td>
      ) : null}
    </tr>
  );
}
