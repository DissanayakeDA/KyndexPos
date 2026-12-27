/*
 * Code 128 barcodes, as read by every barcode scanner, for the bill number at
 * the foot of a receipt. Even runs of digits use code set C (two digits a
 * symbol, so the bars are wider for the same space); anything else code set B.
 */

/** Bar and space widths of each symbol, in modules. 106 is the stop symbol. */
// prettier-ignore
const PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213',
  '122312', '132212', '221213', '221312', '231212', '112232', '122132',
  '122231', '113222', '123122', '123221', '223211', '221132', '221231',
  '213212', '223112', '312131', '311222', '321122', '321221', '312212',
  '322112', '322211', '212123', '212321', '232121', '111323', '131123',
  '131321', '112313', '132113', '132311', '211313', '231113', '231311',
  '112133', '112331', '132131', '113123', '113321', '133121', '313121',
  '211331', '231131', '213113', '213311', '213131', '311123', '311321',
  '331121', '312113', '312311', '332111', '314111', '221411', '431111',
  '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114',
  '413111', '241112', '134111', '111242', '121142', '121241', '114212',
  '124112', '124211', '411212', '421112', '421211', '212141', '214121',
  '412121', '111143', '111341', '131141', '114113', '114311', '411113',
  '411311', '113141', '114131', '311141', '411131', '211412', '211214',
  '211232', '2331112',
];

const START_B = 104;
const START_C = 105;
const STOP = 106;

/** The symbol values of a text, start, check and stop symbols included. */
export function code128Symbols(text: string): number[] {
  if (!/^[\x20-\x7e]+$/.test(text))
    throw new Error('A Code 128 barcode takes letters, digits and signs');
  const symbols: number[] = [];
  if (/^(\d\d)+$/.test(text)) {
    symbols.push(START_C);
    for (let index = 0; index < text.length; index += 2)
      symbols.push(Number(text.slice(index, index + 2)));
  } else {
    symbols.push(START_B);
    for (const char of text) symbols.push(char.charCodeAt(0) - 32);
  }
  const check =
    symbols.reduce((sum, value, index) => sum + value * Math.max(index, 1), 0) %
    103;
  return [...symbols, check, STOP];
}

/** Widths of the bars and the spaces between them, bar first, in modules. */
export function code128(text: string): number[] {
  return code128Symbols(text).flatMap((symbol) =>
    [...PATTERNS[symbol]].map(Number),
  );
}

/** For tests: every symbol's widths. */
export const CODE128_PATTERNS: readonly string[] = PATTERNS;
