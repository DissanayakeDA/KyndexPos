import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiError } from '../../../common/errors/api-error';
import { IS_PUBLIC_KEY } from '../decorators';
import { PrincipalService } from '../principal.service';
import { TokenVerifierService } from '../token-verifier.service';
import type { AuthenticatedRequest } from '../principal';

export function extractBearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const [scheme, token] = header.split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : null;
}

/**
 * Global guard: every route requires a valid Cognito access token unless it is
 * marked `@Public()`. Attaches the authorization `Principal` to the request.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenVerifierService,
    private readonly principals: PrincipalService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = extractBearerToken(request.headers.authorization);
    if (!token) throw ApiError.unauthorized();

    const claims = await this.tokens.verifyAccessToken(token);
    request.principal = await this.principals.resolve(claims.sub);
    request.accessToken = token;
    return true;
  }
}
