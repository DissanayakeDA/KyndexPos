'use client';

import Link from 'next/link';
import { type ReactNode, useActionState } from 'react';
import {
  IconCategory,
  IconEqual,
  IconFileSpreadsheet,
  IconPencil,
  IconPlus,
  type Icon,
} from '@tabler/icons-react';
import type {
  ProductImportIssue,
  ProductImportResult,
} from '@kyndex-pos/shared-contracts';
import { SubmitButton } from '../../../../components/form';
import { columnHeader } from '../../../../lib/product-sheet';
import { importProductsAction } from './actions';
import { type ImportState, initialImportState } from './import-state';

/** Issues listed on the page; the rest are counted. */
const ISSUES_SHOWN = 200;

export function ImportProducts({
  shopId,
  templateHref,
  exportHref,
}: {
  /** Super admins only: the shop to import into. */
  shopId?: string;
  templateHref: string;
  exportHref: string;
}) {
  const [state, action] = useActionState(
    importProductsAction,
    initialImportState,
  );
  const shopField = shopId ? (
    <input type="hidden" name="shopId" value={shopId} />
  ) : null;

  return (
    <div className="stack">
      <div className="card">
        <div className="card__header">
          <h2>1. Prepare the sheet</h2>
        </div>
        <div className="card__body">
          <p className="muted" style={{ marginBottom: 14 }}>
            Fill in the template, one product per row. To change products you
            already have, export them, edit the rows and import the file back:
            each row keeps its Product ID, so it updates that product.
          </p>
          <div className="row">
            <a href={templateHref} className="button button--secondary">
              <IconFileSpreadsheet size={18} stroke={1.75} aria-hidden />
              Download template
            </a>
            <a href={exportHref} className="button button--secondary">
              Export current products
            </a>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card__header">
          <h2>2. Check the file</h2>
        </div>
        <div className="card__body">
          <form action={action} className="form">
            {shopField}
            <input type="hidden" name="intent" value="check" />
            <div className="field">
              <label htmlFor="field-file" className="field__label">
                Excel file (.xlsx)
              </label>
              <input
                id="field-file"
                name="file"
                type="file"
                className="input file-input"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                required
              />
              <span className="field__hint">
                Up to 5 MB and 2,000 products. Nothing is saved until you
                confirm the preview.
              </span>
            </div>
            {state.step === 'upload' && (state.error || state.problems) ? (
              <FileProblems state={state} />
            ) : null}
            <div className="row">
              <SubmitButton pendingLabel="Checking…">Check file</SubmitButton>
            </div>
          </form>
        </div>
      </div>

      {state.step === 'preview' && state.result ? (
        <Preview
          state={state}
          result={state.result}
          action={action}
          shopField={shopField}
        />
      ) : null}
      {state.step === 'done' && state.result ? (
        <Done fileName={state.fileName} result={state.result} />
      ) : null}
    </div>
  );
}

function FileProblems({ state }: { state: ImportState }) {
  return (
    <div className="alert alert--error" role="alert">
      <strong>
        {state.fileName ? `${state.fileName}: ` : ''}
        {state.error ?? 'This file cannot be imported.'}
      </strong>
      {state.problems ? (
        <ul className="alert__list">
          {state.problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Preview({
  state,
  result,
  action,
  shopField,
}: {
  state: ImportState;
  result: ProductImportResult;
  action: (formData: FormData) => void;
  shopField: ReactNode;
}) {
  const issues = [...result.issues].sort((a, b) => a.row - b.row);
  const changes = result.created + result.updated;

  return (
    <div className="card">
      <div className="card__header">
        <h2>3. Preview{state.fileName ? `: ${state.fileName}` : ''}</h2>
      </div>
      <div className="card__body stack">
        <Counts result={result} saved={false} />

        {issues.length > 0 ? (
          <>
            <div className="alert alert--error" role="alert">
              <strong>
                {issues.length === 1
                  ? '1 problem found.'
                  : `${issues.length.toLocaleString('en-GB')} problems found.`}{' '}
                Nothing was imported.
              </strong>{' '}
              Fix these rows in the file, save it and check it again.
            </div>
            <IssueTable issues={issues} />
          </>
        ) : changes === 0 ? (
          <div className="alert alert--info" role="status">
            Every product in the file is already up to date. There is nothing to
            import.
          </div>
        ) : (
          <form action={action} className="row">
            {shopField}
            <input type="hidden" name="intent" value="import" />
            <input type="hidden" name="rows" value={state.rows ?? ''} />
            <input
              type="hidden"
              name="reorderLevels"
              value={state.reorderLevels ? '1' : ''}
            />
            <input
              type="hidden"
              name="sinhalaNames"
              value={state.sinhalaNames ? '1' : ''}
            />
            <input type="hidden" name="fileName" value={state.fileName ?? ''} />
            <SubmitButton variant="success" pendingLabel="Importing…">
              {importLabel(result.created, result.updated)}
            </SubmitButton>
            <span className="muted">
              Products are saved together: all of them or none.
            </span>
          </form>
        )}
      </div>
    </div>
  );
}

function importLabel(created: number, updated: number): string {
  const parts = [
    created ? `add ${created.toLocaleString('en-GB')}` : '',
    updated ? `update ${updated.toLocaleString('en-GB')}` : '',
  ].filter(Boolean);
  const text = parts.join(' and ');
  return `Import: ${text} product${created + updated === 1 ? '' : 's'}`;
}

function Counts({
  result,
  saved,
}: {
  result: ProductImportResult;
  saved: boolean;
}) {
  return (
    <>
      <div className="tile-grid tile-grid--compact">
        <CountTile
          tone="accent"
          icon={IconPlus}
          label={saved ? 'Added' : 'New products'}
          value={result.created}
        />
        <CountTile
          tone="brand"
          icon={IconPencil}
          label={saved ? 'Updated' : 'Will be updated'}
          value={result.updated}
        />
        <CountTile
          tone="teal"
          icon={IconEqual}
          label="Unchanged"
          value={result.unchanged}
        />
        <CountTile
          tone="info"
          icon={IconCategory}
          label={saved ? 'Categories added' : 'New categories'}
          value={result.newCategories.length}
        />
      </div>
      {result.newCategories.length > 0 ? (
        <p className="muted">
          {saved ? 'Added categories: ' : 'New categories: '}
          {result.newCategories.join(', ')}
        </p>
      ) : null}
    </>
  );
}

function CountTile({
  tone,
  icon: TileIcon,
  label,
  value,
}: {
  tone: 'accent' | 'brand' | 'teal' | 'info';
  icon: Icon;
  label: string;
  value: number;
}) {
  return (
    <div className={`stat-tile stat-tile--${tone}`}>
      <span className="stat-tile__icon" aria-hidden="true">
        <TileIcon size={22} stroke={1.75} />
      </span>
      <div className="stat-tile__text">
        <div className="stat-tile__label">{label}</div>
        <div className="stat-tile__value">{value.toLocaleString('en-GB')}</div>
      </div>
    </div>
  );
}

function IssueTable({ issues }: { issues: ProductImportIssue[] }) {
  const shown = issues.slice(0, ISSUES_SHOWN);
  return (
    <>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th className="num" style={{ width: 70 }}>
                Row
              </th>
              <th style={{ width: 180 }}>Column</th>
              <th>Problem</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((issue, index) => (
              <tr key={`${issue.row}-${issue.field ?? ''}-${index}`}>
                <td className="num">{issue.row}</td>
                <td>
                  {columnHeader(issue.field) ?? (
                    <span className="muted">—</span>
                  )}
                </td>
                <td>{issue.message}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {issues.length > shown.length ? (
        <p className="muted">
          And {(issues.length - shown.length).toLocaleString('en-GB')} more. Fix
          these first, then check the file again.
        </p>
      ) : null}
    </>
  );
}

function Done({
  fileName,
  result,
}: {
  fileName?: string;
  result: ProductImportResult;
}) {
  return (
    <div className="card">
      <div className="card__header">
        <h2>Imported{fileName ? `: ${fileName}` : ''}</h2>
      </div>
      <div className="card__body stack">
        <div className="alert alert--success" role="status">
          The products were saved.
        </div>
        <Counts result={result} saved />
        <div className="row">
          <Link href="/products" className="button">
            View products
          </Link>
        </div>
      </div>
    </div>
  );
}
