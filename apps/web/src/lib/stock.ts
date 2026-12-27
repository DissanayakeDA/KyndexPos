import { EXPIRY_SOON_DAYS } from '@kyndex-pos/shared-contracts';

/** Batches expiring within this many days are flagged, as in the stock alerts. */
export { EXPIRY_SOON_DAYS };

/** Shops are in Sri Lanka: "today" is the date there. */
const SHOP_TIME_ZONE = 'Asia/Colombo';

/** Today's date as `YYYY-MM-DD`. */
export function todayIso(now: Date = new Date()): string {
  // en-CA writes dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: SHOP_TIME_ZONE }).format(
    now,
  );
}

export type ExpiryStatus = 'expired' | 'soon' | 'ok';

/** Whether a batch has expired, expires soon, or is fine. Null without a date. */
export function expiryStatus(
  expiryDate: string | null,
  today: string = todayIso(),
): ExpiryStatus | null {
  if (!expiryDate) return null;
  if (expiryDate < today) return 'expired';
  return daysBetween(today, expiryDate) <= EXPIRY_SOON_DAYS ? 'soon' : 'ok';
}

/** Whole days from one `YYYY-MM-DD` date to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/** `2027-06-30` → "30 Jun 2027". */
export function formatDate(value: string | null): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(`${value}T00:00:00Z`));
}

const QUANTITY = new Intl.NumberFormat('en-LK', { maximumFractionDigits: 3 });

/** A signed stock change: "+10", "−2.5". */
export function formatChange(quantity: string): string {
  const value = Number(quantity);
  return `${value < 0 ? '−' : '+'}${QUANTITY.format(Math.abs(value))}`;
}
