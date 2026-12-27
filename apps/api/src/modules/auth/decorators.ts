import {
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { Permission } from '@kyndex-pos/shared-contracts';
import type { AuthenticatedRequest, Principal } from './principal';

export const IS_PUBLIC_KEY = 'kyndex:is-public';
export const PERMISSIONS_KEY = 'kyndex:permissions';

/** Skips authentication. Every other route requires a valid access token. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/**
 * Requires all listed permissions. On both a controller and a handler, the
 * requirements add up.
 */
export const RequirePermissions = (...permissions: Permission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

/** Injects the authenticated `Principal`. */
export const CurrentPrincipal = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): Principal => {
    const principal = ctx
      .switchToHttp()
      .getRequest<AuthenticatedRequest>().principal;
    if (!principal) {
      throw new Error(
        'CurrentPrincipal used on a route without authentication',
      );
    }
    return principal;
  },
);

/** Injects the raw access token of the current request. */
export const AccessToken = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): string => {
    const token = ctx
      .switchToHttp()
      .getRequest<AuthenticatedRequest>().accessToken;
    if (!token)
      throw new Error('AccessToken used on a route without authentication');
    return token;
  },
);
