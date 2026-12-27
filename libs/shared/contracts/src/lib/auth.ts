import { z } from 'zod';
import type { Permission, Role } from './rbac';

/** Email or username, as typed on the sign-in form. Matching is case-insensitive. */
export const identifierSchema = z
  .string()
  .trim()
  .min(1, 'Enter your email or username')
  .max(254)
  .transform((value) => value.toLowerCase());

/** Mirrors the Cognito password policy in infra/lib/auth-stack.ts. Keep the two in sync. */
export const PASSWORD_POLICY = {
  minLength: 10,
  rules: [
    { test: /[a-z]/, message: 'one lowercase letter' },
    { test: /[A-Z]/, message: 'one uppercase letter' },
    { test: /[0-9]/, message: 'one number' },
  ],
} as const;

export const PASSWORD_POLICY_HINT = `At least ${PASSWORD_POLICY.minLength} characters, with ${PASSWORD_POLICY.rules
  .map((rule) => rule.message)
  .join(', ')}.`;

export const newPasswordSchema = z
  .string()
  .max(256)
  .superRefine((value, ctx) => {
    if (value.length < PASSWORD_POLICY.minLength) {
      ctx.addIssue({
        code: 'custom',
        message: `Must be at least ${PASSWORD_POLICY.minLength} characters`,
      });
    }
    for (const rule of PASSWORD_POLICY.rules) {
      if (!rule.test.test(value)) {
        ctx.addIssue({
          code: 'custom',
          message: `Must contain ${rule.message}`,
        });
      }
    }
  });

const passwordSchema = z.string().min(1, 'Enter your password').max(256);

export const loginRequestSchema = z.object({
  identifier: identifierSchema,
  password: passwordSchema,
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const newPasswordChallengeRequestSchema = z.object({
  /** Cognito username from the `new_password_required` response. */
  username: z.string().min(1).max(128),
  session: z.string().min(1).max(4096),
  newPassword: newPasswordSchema,
});
export type NewPasswordChallengeRequest = z.infer<
  typeof newPasswordChallengeRequestSchema
>;

export const refreshRequestSchema = z.object({
  /** Cognito username (the `username` returned with the tokens). */
  username: z.string().min(1).max(128),
  refreshToken: z.string().min(1).max(8192),
});
export type RefreshRequest = z.infer<typeof refreshRequestSchema>;

export const logoutRequestSchema = z.object({
  refreshToken: z.string().min(1).max(8192),
});
export type LogoutRequest = z.infer<typeof logoutRequestSchema>;

export const forgotPasswordRequestSchema = z.object({
  identifier: identifierSchema,
});
export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>;

export const resetPasswordRequestSchema = z.object({
  identifier: identifierSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit code from the email'),
  newPassword: newPasswordSchema,
});
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;

export const changePasswordRequestSchema = z.object({
  currentPassword: passwordSchema,
  newPassword: newPasswordSchema,
});
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  /** Access token lifetime in seconds. */
  expiresIn: number;
  /** Cognito username: needed to refresh tokens. */
  username: string;
}

export type RefreshedTokens = Omit<AuthTokens, 'refreshToken'> & {
  refreshToken?: string;
};

export type LoginResponse =
  | { type: 'tokens'; tokens: AuthTokens }
  | { type: 'new_password_required'; username: string; session: string };

export interface SessionShop {
  id: string;
  name: string;
  slug: string;
}

/** `GET /api/v1/auth/me`: the signed-in user and what they can do. */
export interface CurrentUser {
  id: string;
  role: Role;
  fullName: string;
  email: string | null;
  username: string | null;
  shop: SessionShop | null;
  permissions: Permission[];
}
