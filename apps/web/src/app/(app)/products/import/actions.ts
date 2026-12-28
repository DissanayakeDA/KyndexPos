'use server';

import type { ProductImportResult } from '@kyndex-pos/shared-contracts';
import { apiFetch, ApiRequestError } from '../../../../lib/api/client';
import { readProductSheet, type SheetRow } from '../../../../lib/product-sheet';
import {
  MAX_UPLOAD_BYTES,
  readUploadedWorkbook,
  WorkbookReadError,
} from '../../../../lib/product-workbook';
import type { ImportState } from './import-state';

/**
 * The import, in two steps. `check` reads the uploaded sheet and asks the API
 * what it would change (a dry run). `import` sends the same rows again to save
 * them. The API checks every row both times, so nothing is trusted from the
 * browser between the steps.
 */
export async function importProductsAction(
  _prev: ImportState,
  formData: FormData,
): Promise<ImportState> {
  const shopId = stringField(formData, 'shopId');
  const intent = stringField(formData, 'intent');

  if (intent === 'import') {
    const fileName = stringField(formData, 'fileName');
    let rows: unknown;
    try {
      rows = JSON.parse(stringField(formData, 'rows') ?? '');
    } catch {
      rows = null;
    }
    if (!Array.isArray(rows))
      return { step: 'upload', error: 'Choose the file again.' };
    return send({
      shopId,
      rows: rows as SheetRow[],
      fileName,
      reorderLevels: stringField(formData, 'reorderLevels') === '1',
      sinhalaNames: stringField(formData, 'sinhalaNames') === '1',
      dryRun: false,
    });
  }

  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0)
    return { step: 'upload', error: 'Choose an Excel file to import.' };
  const fileName = file.name.slice(0, 120);
  if (!/\.xlsx$/i.test(file.name))
    return {
      step: 'upload',
      error: /\.(xls|csv|ods)$/i.test(file.name)
        ? 'Open the file in Excel and save it as an Excel workbook (.xlsx), then choose it again.'
        : 'Choose an Excel workbook (.xlsx).',
    };
  if (file.size > MAX_UPLOAD_BYTES)
    return {
      step: 'upload',
      error: `The file is larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB. Split it into smaller files.`,
    };

  let rows: SheetRow[];
  let reorderLevels: boolean;
  let sinhalaNames: boolean;
  try {
    const sheet = readProductSheet(
      await readUploadedWorkbook(await file.arrayBuffer()),
    );
    if (sheet.problems.length > 0)
      return { step: 'upload', fileName, problems: sheet.problems };
    rows = sheet.rows;
    reorderLevels = sheet.fields.includes('reorderLevel');
    sinhalaNames = sheet.fields.includes('sinhalaName');
  } catch (error) {
    if (error instanceof WorkbookReadError)
      return { step: 'upload', fileName, error: error.message };
    throw error;
  }
  return send({
    shopId,
    rows,
    fileName,
    reorderLevels,
    sinhalaNames,
    dryRun: true,
  });
}

async function send(input: {
  shopId: string | undefined;
  rows: SheetRow[];
  fileName: string | undefined;
  /** The sheet has the Reorder level column. */
  reorderLevels: boolean;
  /** The sheet has the Sinhala name column. */
  sinhalaNames: boolean;
  dryRun: boolean;
}): Promise<ImportState> {
  const { shopId, rows, fileName, reorderLevels, sinhalaNames, dryRun } = input;
  try {
    const result = await apiFetch<ProductImportResult>(
      '/api/v1/products/import',
      {
        method: 'POST',
        body: { shopId, dryRun, reorderLevels, sinhalaNames, rows },
      },
    );
    if (result.saved) return { step: 'done', fileName, result };
    return {
      step: 'preview',
      fileName,
      result,
      // Kept for the import step only when there is something to save.
      rows: result.issues.length === 0 ? JSON.stringify(rows) : undefined,
      reorderLevels,
      sinhalaNames,
    };
  } catch (error) {
    if (error instanceof ApiRequestError) {
      const details = Object.values(error.fieldErrors);
      return {
        step: 'upload',
        fileName,
        error: error.message,
        problems: details.length > 0 ? details : undefined,
      };
    }
    throw error;
  }
}

function stringField(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  return typeof value === 'string' && value !== '' ? value : undefined;
}
