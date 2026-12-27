import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { ApiError } from '../../common/errors/api-error';
import type { Env } from '../../config/env';

export interface AccessTokenClaims {
  sub: string;
  /** Internal Cognito username (equals `users.id`). */
  username: string;
  exp: number;
}

function createVerifier(userPoolId: string, clientId: string) {
  return CognitoJwtVerifier.create({
    userPoolId,
    clientId,
    tokenUse: 'access',
  });
}

/**
 * Verifies Cognito access tokens locally: signature (JWKS, cached), issuer,
 * client id, token use and expiry. No network call per request.
 */
@Injectable()
export class TokenVerifierService implements OnModuleInit {
  private readonly logger = new Logger(TokenVerifierService.name);
  private readonly verifier: ReturnType<typeof createVerifier>;

  constructor(config: ConfigService<Env, true>) {
    this.verifier = createVerifier(
      config.get('COGNITO_USER_POOL_ID', { infer: true }),
      config.get('COGNITO_CLIENT_ID', { infer: true }),
    );
  }

  /** Pre-loads the signing keys so the first request does not pay for it. */
  async onModuleInit(): Promise<void> {
    try {
      await this.verifier.hydrate();
    } catch (error) {
      this.logger.warn(
        `Could not pre-load Cognito signing keys (they will load on first use): ${(error as Error).message}`,
      );
    }
  }

  async verifyAccessToken(token: string): Promise<AccessTokenClaims> {
    try {
      const payload = await this.verifier.verify(token);
      return { sub: payload.sub, username: payload.username, exp: payload.exp };
    } catch {
      throw ApiError.unauthorized(
        'AUTH_TOKEN_INVALID',
        'Invalid or expired access token',
      );
    }
  }
}
