import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Permission } from '@kyndex-pos/shared-contracts';
import { ApiError } from '../../../common/errors/api-error';
import { PERMISSIONS_KEY } from '../decorators';
import type { AuthenticatedRequest } from '../principal';

/** Global guard: enforces `@RequirePermissions(...)`. Runs after `JwtAuthGuard`. */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndMerge<Permission[]>(
      PERMISSIONS_KEY,
      [context.getClass(), context.getHandler()],
    );
    if (!required || required.length === 0) return true;

    const principal = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>().principal;
    if (!principal) {
      // A @Public() route that also requires permissions is a programming error. Fail closed.
      throw ApiError.unauthorized();
    }

    const missing = required.filter(
      (permission) => !principal.permissions.has(permission),
    );
    if (missing.length > 0) {
      throw ApiError.forbidden(
        'FORBIDDEN',
        `Missing permission: ${missing.join(', ')}`,
      );
    }
    return true;
  }
}
