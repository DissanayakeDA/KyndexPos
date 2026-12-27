/*
 * Exact arithmetic on amounts and quantities. They travel as decimal strings
 * ("1250.50", "2.500"), and are added and multiplied here as whole cents and
 * thousandths, so a bill never gains or loses a cent to floating point.
 */

function toUnits(value: string | number, decimals: number): number {
  const text =
    typeof value === 'number' ? value.toFixed(decimals) : value.trim();
  const negative = text.startsWith('-');
  const [whole = '0', fraction = ''] = text.replace(/^[-+]/, '').split('.');
  const units =
    Number(whole || '0') * 10 ** decimals +
    Number(fraction.padEnd(decimals, '0').slice(0, decimals) || '0');
  return negative ? -units : units;
}

function fromUnits(units: number, decimals: number): string {
  const sign = units < 0 ? '-' : '';
  const absolute = Math.abs(Math.round(units));
  const scale = 10 ** decimals;
  const whole = Math.floor(absolute / scale);
  const fraction = String(absolute % scale).padStart(decimals, '0');
  return `${sign}${whole}.${fraction}`;
}

/** "1250.5" → 125050 */
export function toCents(amount: string | number): number {
  return toUnits(amount, 2);
}

/** 125050 → "1250.50" */
export function fromCents(cents: number): string {
  return fromUnits(cents, 2);
}

/** "2.5" → 2500 */
export function toThousandths(quantity: string | number): number {
  return toUnits(quantity, 3);
}

/** 2500 → "2.500" */
export function fromThousandths(value: number): string {
  return fromUnits(value, 3);
}

/** Quantity × price, in cents, rounded half up: 1.5 kg at Rs 333.33 → 49999.5 → 50000. */
export function multiplyCents(quantity: string, unitPrice: string): number {
  const product = BigInt(toThousandths(quantity)) * BigInt(toCents(unitPrice));
  const negative = product < 0n;
  const absolute = negative ? -product : product;
  const cents = (absolute + 500n) / 1000n;
  return Number(negative ? -cents : cents);
}

/** Sum of amounts, as an amount. */
export function sumMoney(amounts: readonly (string | number)[]): string {
  return fromCents(amounts.reduce<number>((sum, a) => sum + toCents(a), 0));
}
