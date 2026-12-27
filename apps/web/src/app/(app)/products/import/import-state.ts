import type { ProductImportResult } from '@kyndex-pos/shared-contracts';

/** Where the import page is: choosing a file, checking the preview, or done. */
export interface ImportState {
  step: 'upload' | 'preview' | 'done';
  fileName?: string;
  /** A problem with the request or the file. */
  error?: string;
  /** Problems with the sheet as a whole, such as missing columns. */
  problems?: string[];
  result?: ProductImportResult;
  /** The checked rows as JSON, sent again to import them. */
  rows?: string;
}

export const initialImportState: ImportState = { step: 'upload' };
