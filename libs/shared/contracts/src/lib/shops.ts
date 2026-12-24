import { z } from 'zod';
import { paginationQuerySchema } from './pagination';
import { emailSchema, fullNameSchema } from './users';

export const SHOP_STATUSES = ['active', 'suspended'] as const;
export type ShopStatus = (typeof SHOP_STATUSES)[number];

export const shopSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Shop code must be at least 3 characters')
  .max(40, 'Shop code must be at most 40 characters')
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Use lowercase letters, numbers and single dashes',
  );

export const createShopRequestSchema = z.object({
  name: z.string().trim().min(2, 'Enter the shop name').max(120),
  slug: shopSlugSchema,
  /** The shop's first admin. Cognito emails them an invitation. */
  owner: z.object({
    fullName: fullNameSchema,
    email: emailSchema,
  }),
});
export type CreateShopRequest = z.infer<typeof createShopRequestSchema>;

export const updateShopRequestSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    status: z.enum(SHOP_STATUSES).optional(),
  })
  .refine((value) => value.name !== undefined || value.status !== undefined, {
    message: 'Nothing to update',
  });
export type UpdateShopRequest = z.infer<typeof updateShopRequestSchema>;

export const listShopsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(SHOP_STATUSES).optional(),
  search: z.string().trim().max(100).optional(),
});
export type ListShopsQuery = z.infer<typeof listShopsQuerySchema>;

export interface ShopSummary {
  id: string;
  name: string;
  slug: string;
  status: ShopStatus;
  userCount: number;
  createdAt: string;
}
