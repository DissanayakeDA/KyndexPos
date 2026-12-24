import { z } from 'zod';
import { newPasswordSchema } from './auth';
import { paginationQuerySchema } from './pagination';
import { PERMISSIONS, ROLES, type Permission, type Role } from './rbac';

export const USER_STATUSES = ['invited', 'active', 'disabled'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'Username must be at least 3 characters')
  .max(32, 'Username must be at most 32 characters')
  .regex(
    /^[a-z0-9][a-z0-9._-]*$/,
    'Use letters, numbers, dots, dashes or underscores, starting with a letter or number',
  )
  .refine((value) => !value.includes('@'), 'Username cannot contain @');

export const emailSchema = z
  .email('Enter a valid email address')
  .max(254)
  .transform((value) => value.toLowerCase());

export const fullNameSchema = z.string().trim().min(1, 'Enter a name').max(120);

const permissionSchema = z.enum(PERMISSIONS);

export const createUserRequestSchema = z
  .object({
    role: z.enum(ROLES),
    fullName: fullNameSchema,
    email: emailSchema.optional(),
    username: usernameSchema.optional(),
    /**
     * Required when there is no email (Cognito cannot send an invitation). The
     * user must change it at first sign-in. With an email, Cognito emails a
     * generated temporary password instead.
     */
    temporaryPassword: newPasswordSchema.optional(),
    /** Super admins only: the shop the new admin or cashier belongs to. */
    shopId: z.uuid().optional(),
    /** Extra permissions for cashiers. Must be assignable to the role. */
    permissions: z.array(permissionSchema).max(PERMISSIONS.length).optional(),
  })
  .refine((value) => value.email || value.username, {
    message: 'Provide an email address, a username, or both',
    path: ['email'],
  })
  .refine((value) => value.email || value.temporaryPassword, {
    message:
      'A temporary password is required when the user has no email address',
    path: ['temporaryPassword'],
  });
export type CreateUserRequest = z.infer<typeof createUserRequestSchema>;

export const updateUserRequestSchema = z
  .object({
    fullName: fullNameSchema.optional(),
    status: z.enum(['active', 'disabled']).optional(),
  })
  .refine(
    (value) => value.fullName !== undefined || value.status !== undefined,
    {
      message: 'Nothing to update',
    },
  );
export type UpdateUserRequest = z.infer<typeof updateUserRequestSchema>;

export const setUserPermissionsRequestSchema = z.object({
  permissions: z.array(permissionSchema).max(PERMISSIONS.length),
});
export type SetUserPermissionsRequest = z.infer<
  typeof setUserPermissionsRequestSchema
>;

export const resetUserPasswordRequestSchema = z.object({
  /**
   * For users without email: the new temporary password to hand over.
   * For users with email, omit it and Cognito emails a reset code.
   */
  temporaryPassword: newPasswordSchema.optional(),
});
export type ResetUserPasswordRequest = z.infer<
  typeof resetUserPasswordRequestSchema
>;

export const listUsersQuerySchema = paginationQuerySchema.extend({
  shopId: z.uuid().optional(),
  role: z.enum(ROLES).optional(),
  status: z.enum(USER_STATUSES).optional(),
  search: z.string().trim().max(100).optional(),
});
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export interface UserSummary {
  id: string;
  role: Role;
  status: UserStatus;
  fullName: string;
  email: string | null;
  username: string | null;
  shop: { id: string; name: string } | null;
  /** Extra permissions granted on top of the role defaults. */
  grantedPermissions: Permission[];
  /** Effective permissions (role defaults plus grants). */
  permissions: Permission[];
  lastLoginAt: string | null;
  createdAt: string;
}
