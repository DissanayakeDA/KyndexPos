import { z } from 'zod';
import { toCents } from './money';
import { paginationQuerySchema } from './pagination';
import { moneySchema } from './products';

/*
 * Customers of a shop. A customer who buys on credit, or pays part of a bill,
 * owes the rest: their balance. Every change to the balance is an entry in the
 * customer's account: a bill adds to it, a payment takes it away.
 */

export const customerNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter the customer’s name')
  .max(120, 'Name must be at most 120 characters');

/** A phone number, stored without spaces or dashes: "077 123 4567" → "0771234567". */
export const phoneSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s()-]/g, ''))
  .refine(
    (value) => /^\+?\d{7,15}$/.test(value),
    'Enter a phone number of 7 to 15 digits',
  );

const customerFields = {
  name: customerNameSchema,
  phone: phoneSchema.optional(),
  address: z
    .string()
    .trim()
    .max(300, 'Address must be at most 300 characters')
    .optional(),
  note: z
    .string()
    .trim()
    .max(500, 'Note must be at most 500 characters')
    .optional(),
};

export const createCustomerRequestSchema = z.object({
  ...customerFields,
  /** Super admins only: the customer's shop. */
  shopId: z.uuid().optional(),
});
export type CreateCustomerRequest = z.infer<typeof createCustomerRequestSchema>;

export const updateCustomerRequestSchema = z.object(customerFields);
export type UpdateCustomerRequest = z.infer<typeof updateCustomerRequestSchema>;

export const listCustomersQuerySchema = paginationQuerySchema.extend({
  /** Name or phone. */
  search: z.string().trim().max(100).optional(),
  /** Only customers who owe money. */
  owing: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  shopId: z.uuid().optional(),
});
export type ListCustomersQuery = z.infer<typeof listCustomersQuerySchema>;

/** How a customer pays off what they owe. */
export const CUSTOMER_PAYMENT_METHODS = ['cash', 'card'] as const;
export type CustomerPaymentMethod = (typeof CUSTOMER_PAYMENT_METHODS)[number];

export const CUSTOMER_PAYMENT_METHOD_LABELS: Record<
  CustomerPaymentMethod,
  string
> = { cash: 'Cash', card: 'Card' };

export const recordCustomerPaymentRequestSchema = z.object({
  method: z.enum(CUSTOMER_PAYMENT_METHODS, {
    error: 'Choose how they paid',
  }),
  amount: moneySchema('the amount paid').refine(
    (value) => toCents(value) > 0,
    'Enter the amount paid above zero',
  ),
  note: z
    .string()
    .trim()
    .max(500, 'Note must be at most 500 characters')
    .optional(),
});
export type RecordCustomerPaymentRequest = z.infer<
  typeof recordCustomerPaymentRequestSchema
>;

/** What changed a customer's balance. */
export const CUSTOMER_ENTRY_TYPES = [
  /** The unpaid part of a bill. */
  'sale',
  /** A payment of what they owe. */
  'payment',
  /** Taken off what they owe by a void or refund of a bill. */
  'refund',
] as const;
export type CustomerEntryType = (typeof CUSTOMER_ENTRY_TYPES)[number];

export const CUSTOMER_ENTRY_LABELS: Record<CustomerEntryType, string> = {
  sale: 'Bill on credit',
  payment: 'Payment',
  refund: 'Refund',
};

export const listCustomerEntriesQuerySchema = paginationQuerySchema;
export type ListCustomerEntriesQuery = z.infer<
  typeof listCustomerEntriesQuerySchema
>;

export interface Customer {
  id: string;
  shop: { id: string; name: string };
  name: string;
  phone: string | null;
  address: string | null;
  note: string | null;
  /** What the customer owes the shop. */
  balance: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerEntry {
  id: string;
  type: CustomerEntryType;
  /** Signed: positive adds to what they owe; negative is a payment or refund. */
  amount: string;
  balanceAfter: string;
  /** The bill, for bills on credit and refunds. */
  sale: { id: string; number: number } | null;
  method: CustomerPaymentMethod | null;
  note: string | null;
  createdBy: { id: string; fullName: string } | null;
  createdAt: string;
}
