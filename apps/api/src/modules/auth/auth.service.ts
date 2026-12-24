import { Injectable, Logger } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import {
  type Database,
  InjectDatabase,
  schema,
} from '@kyndex-pos/api-database';
import {
  type AuthTokens,
  type ChangePasswordRequest,
  type CurrentUser,
  type ForgotPasswordRequest,
  type LoginRequest,
  type LoginResponse,
  type NewPasswordChallengeRequest,
  PERMISSIONS,
  type RefreshedTokens,
  type RefreshRequest,
  type ResetPasswordRequest,
} from '@kyndex-pos/shared-contracts';
import { ApiError } from '../../common/errors/api-error';
import type { RequestMeta } from '../../common/http/request-meta';
import { AuditService } from '../audit/audit.service';
import { CognitoService, type CognitoTokens } from './cognito/cognito.service';
import type { Principal } from './principal';
import { PrincipalService } from './principal.service';
import { TokenVerifierService } from './token-verifier.service';

const { users, shops } = schema;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly cognito: CognitoService,
    private readonly tokens: TokenVerifierService,
    private readonly principals: PrincipalService,
    private readonly audit: AuditService,
  ) {}

  async login(
    { identifier, password }: LoginRequest,
    meta: RequestMeta,
  ): Promise<LoginResponse> {
    let result;
    try {
      result = await this.cognito.signInWithPassword(identifier, password);
    } catch (error) {
      await this.audit.recordSafely({
        action: 'auth.login',
        outcome: 'failure',
        metadata: { identifier, reason: errorCode(error) },
        meta,
      });
      throw error;
    }

    if (result.type === 'new_password_required') {
      return {
        type: 'new_password_required',
        username: result.username,
        session: result.session,
      };
    }
    const tokens = await this.establishSession(result, meta, {
      identifier,
      method: 'password',
    });
    return { type: 'tokens', tokens };
  }

  async completeNewPassword(
    { username, session, newPassword }: NewPasswordChallengeRequest,
    meta: RequestMeta,
  ): Promise<AuthTokens> {
    const result = await this.cognito.completeNewPassword(
      username,
      session,
      newPassword,
    );
    return this.establishSession(result, meta, { method: 'new_password' });
  }

  async refresh({
    username,
    refreshToken,
  }: RefreshRequest): Promise<RefreshedTokens> {
    const result = await this.cognito.refresh(username, refreshToken);
    const claims = await this.tokens.verifyAccessToken(result.accessToken);
    // Fails if the account was disabled or the shop suspended since sign-in.
    await this.principals.resolve(claims.sub);
    return {
      accessToken: result.accessToken,
      expiresIn: result.expiresIn,
      username: claims.username,
      ...(result.refreshToken ? { refreshToken: result.refreshToken } : {}),
    };
  }

  async logout(
    refreshToken: string,
    principal: Principal | null,
    meta: RequestMeta,
  ): Promise<void> {
    try {
      await this.cognito.revokeRefreshToken(refreshToken);
    } catch (error) {
      // The token may already be expired or revoked. Logging out should still succeed.
      this.logger.debug(
        `Refresh token revocation failed: ${(error as Error).message}`,
      );
    }
    if (principal) {
      await this.audit.recordSafely({
        action: 'auth.logout',
        actorId: principal.userId,
        shopId: principal.shopId,
        meta,
      });
    }
  }

  async forgotPassword(
    { identifier }: ForgotPasswordRequest,
    meta: RequestMeta,
  ): Promise<void> {
    await this.cognito.forgotPassword(identifier);
    await this.audit.recordSafely({
      action: 'auth.password_reset_requested',
      metadata: { identifier },
      meta,
    });
  }

  async resetPassword(
    { identifier, code, newPassword }: ResetPasswordRequest,
    meta: RequestMeta,
  ): Promise<void> {
    try {
      await this.cognito.confirmForgotPassword(identifier, code, newPassword);
    } catch (error) {
      await this.audit.recordSafely({
        action: 'auth.password_reset_completed',
        outcome: 'failure',
        metadata: { identifier, reason: errorCode(error) },
        meta,
      });
      throw error;
    }
    await this.audit.recordSafely({
      action: 'auth.password_reset_completed',
      metadata: { identifier },
      meta,
    });
  }

  async changePassword(
    principal: Principal,
    accessToken: string,
    { currentPassword, newPassword }: ChangePasswordRequest,
    meta: RequestMeta,
  ): Promise<void> {
    await this.cognito.changePassword(
      accessToken,
      currentPassword,
      newPassword,
    );
    await this.audit.recordSafely({
      action: 'auth.password_changed',
      actorId: principal.userId,
      shopId: principal.shopId,
      targetType: 'user',
      targetId: principal.userId,
      meta,
    });
  }

  async me(principal: Principal): Promise<CurrentUser> {
    const [row] = await this.db
      .select({
        id: users.id,
        role: users.role,
        fullName: users.fullName,
        email: users.email,
        username: users.username,
        shopId: shops.id,
        shopName: shops.name,
        shopSlug: shops.slug,
      })
      .from(users)
      .leftJoin(shops, eq(users.shopId, shops.id))
      .where(eq(users.id, principal.userId))
      .limit(1);
    if (!row) throw ApiError.unauthorized();

    return {
      id: row.id,
      role: row.role,
      fullName: row.fullName,
      email: row.email,
      username: row.username,
      shop:
        row.shopId && row.shopName && row.shopSlug
          ? { id: row.shopId, name: row.shopName, slug: row.shopSlug }
          : null,
      permissions: PERMISSIONS.filter((permission) =>
        principal.permissions.has(permission),
      ),
    };
  }

  /**
   * After Cognito accepts the credentials: checks the account is allowed in
   * (provisioned, enabled, shop active), records the sign-in, and returns the tokens.
   */
  private async establishSession(
    tokens: CognitoTokens,
    meta: RequestMeta,
    details: Record<string, unknown>,
  ): Promise<AuthTokens> {
    const claims = await this.tokens.verifyAccessToken(tokens.accessToken);

    let principal: Principal;
    try {
      principal = await this.principals.resolve(claims.sub, {
        bypassCache: true,
      });
    } catch (error) {
      await this.cognito
        .revokeRefreshToken(tokens.refreshToken)
        .catch(() => undefined);
      await this.audit.recordSafely({
        action: 'auth.login',
        outcome: 'failure',
        metadata: { ...details, reason: errorCode(error) },
        meta,
      });
      throw error;
    }

    await this.db
      .update(users)
      .set({
        lastLoginAt: new Date(),
        status: sql`case when ${users.status} = 'invited' then 'active'::user_status else ${users.status} end`,
      })
      .where(eq(users.id, principal.userId));

    await this.audit.recordSafely({
      action: 'auth.login',
      actorId: principal.userId,
      shopId: principal.shopId,
      metadata: details,
      meta,
    });

    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresIn: tokens.expiresIn,
      username: claims.username,
    };
  }
}

function errorCode(error: unknown): string {
  return error instanceof ApiError ? error.code : 'UNKNOWN';
}
