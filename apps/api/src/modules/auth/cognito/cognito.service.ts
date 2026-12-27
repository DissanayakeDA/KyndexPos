import {
  AdminCreateUserCommand,
  AdminDeleteUserCommand,
  AdminDisableUserCommand,
  AdminEnableUserCommand,
  AdminResetUserPasswordCommand,
  AdminSetUserPasswordCommand,
  AdminUpdateUserAttributesCommand,
  AdminUserGlobalSignOutCommand,
  type AttributeType,
  ChangePasswordCommand,
  CognitoIdentityProviderClient,
  ConfirmForgotPasswordCommand,
  ForgotPasswordCommand,
  InitiateAuthCommand,
  type InitiateAuthCommandOutput,
  RespondToAuthChallengeCommand,
  RevokeTokenCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import {
  HttpStatus,
  Injectable,
  Logger,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';
import { ApiError } from '../../../common/errors/api-error';
import type { Env } from '../../../config/env';
import { isCognitoError, mapCognitoError } from './cognito-errors';

export interface CognitoTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export type CognitoSignInResult =
  | ({ type: 'tokens' } & CognitoTokens)
  | { type: 'new_password_required'; username: string; session: string };

export interface CreateCognitoUserInput {
  /** Internal Cognito username. We use the user's UUID (`users.id`). */
  username: string;
  fullName: string;
  email?: string;
  /** Sign-in alias for staff without email. */
  preferredUsername?: string;
  temporaryPassword?: string;
}

/** Computes Cognito's SECRET_HASH for confidential app clients. */
export function computeSecretHash(
  username: string,
  clientId: string,
  clientSecret: string,
): string {
  return createHmac('sha256', clientSecret)
    .update(username + clientId)
    .digest('base64');
}

/**
 * Thin wrapper around the Cognito user pool API. All errors come out as `ApiError`.
 * Public auth calls need no AWS credentials. `admin*` calls use the default
 * credential chain (AWS_PROFILE locally, the task or instance role in production).
 */
@Injectable()
export class CognitoService implements OnModuleDestroy {
  private readonly logger = new Logger(CognitoService.name);
  private readonly client: CognitoIdentityProviderClient;
  private readonly userPoolId: string;
  private readonly clientId: string;
  private readonly clientSecret: string;

  constructor(config: ConfigService<Env, true>) {
    this.client = new CognitoIdentityProviderClient({
      region: config.get('AWS_REGION', { infer: true }),
    });
    this.userPoolId = config.get('COGNITO_USER_POOL_ID', { infer: true });
    this.clientId = config.get('COGNITO_CLIENT_ID', { infer: true });
    this.clientSecret = config.get('COGNITO_CLIENT_SECRET', { infer: true });
  }

  onModuleDestroy(): void {
    this.client.destroy();
  }

  // ── End-user flows ─────────────────────────────────────────────────────────

  async signInWithPassword(
    identifier: string,
    password: string,
  ): Promise<CognitoSignInResult> {
    const output = await this.call(() =>
      this.client.send(
        new InitiateAuthCommand({
          AuthFlow: 'USER_PASSWORD_AUTH',
          ClientId: this.clientId,
          AuthParameters: {
            USERNAME: identifier,
            PASSWORD: password,
            SECRET_HASH: this.secretHash(identifier),
          },
        }),
      ),
    );
    return this.toSignInResult(output);
  }

  async completeNewPassword(
    username: string,
    session: string,
    newPassword: string,
  ): Promise<CognitoTokens> {
    const output = await this.call(() =>
      this.client.send(
        new RespondToAuthChallengeCommand({
          ClientId: this.clientId,
          ChallengeName: 'NEW_PASSWORD_REQUIRED',
          Session: session,
          ChallengeResponses: {
            USERNAME: username,
            NEW_PASSWORD: newPassword,
            SECRET_HASH: this.secretHash(username),
          },
        }),
      ),
    );
    const result = this.toSignInResult(output);
    if (result.type !== 'tokens') {
      throw new ApiError(
        HttpStatus.BAD_GATEWAY,
        'IDENTITY_PROVIDER_ERROR',
        'Unexpected sign-in challenge',
      );
    }
    return result;
  }

  /** `username` must be the internal Cognito username (not the email alias). */
  async refresh(
    username: string,
    refreshToken: string,
  ): Promise<Omit<CognitoTokens, 'refreshToken'> & { refreshToken?: string }> {
    const output = await this.call(() =>
      this.client.send(
        new InitiateAuthCommand({
          AuthFlow: 'REFRESH_TOKEN_AUTH',
          ClientId: this.clientId,
          AuthParameters: {
            REFRESH_TOKEN: refreshToken,
            SECRET_HASH: this.secretHash(username),
          },
        }),
      ),
    );
    const result = output.AuthenticationResult;
    if (!result?.AccessToken) {
      throw ApiError.unauthorized(
        'AUTH_SESSION_EXPIRED',
        'Your session has expired. Please sign in again.',
      );
    }
    return {
      accessToken: result.AccessToken,
      expiresIn: result.ExpiresIn ?? 900,
      refreshToken: result.RefreshToken,
    };
  }

  /** Revokes a refresh token and the access tokens issued from it. Best effort on logout. */
  async revokeRefreshToken(refreshToken: string): Promise<void> {
    await this.call(() =>
      this.client.send(
        new RevokeTokenCommand({
          Token: refreshToken,
          ClientId: this.clientId,
          ClientSecret: this.clientSecret,
        }),
      ),
    );
  }

  /** Emails a reset code. Silently does nothing for unknown or email-less accounts. */
  async forgotPassword(identifier: string): Promise<void> {
    try {
      await this.client.send(
        new ForgotPasswordCommand({
          ClientId: this.clientId,
          Username: identifier,
          SecretHash: this.secretHash(identifier),
        }),
      );
    } catch (error) {
      // Do not reveal whether the account exists or has an email address.
      if (
        isCognitoError(
          error,
          'UserNotFoundException',
          'InvalidParameterException',
          'NotAuthorizedException',
        )
      ) {
        return;
      }
      throw mapCognitoError(error);
    }
  }

  async confirmForgotPassword(
    identifier: string,
    code: string,
    newPassword: string,
  ): Promise<void> {
    await this.call(() =>
      this.client.send(
        new ConfirmForgotPasswordCommand({
          ClientId: this.clientId,
          Username: identifier,
          ConfirmationCode: code,
          Password: newPassword,
          SecretHash: this.secretHash(identifier),
        }),
      ),
    );
  }

  async changePassword(
    accessToken: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    await this.call(() =>
      this.client.send(
        new ChangePasswordCommand({
          AccessToken: accessToken,
          PreviousPassword: currentPassword,
          ProposedPassword: newPassword,
        }),
      ),
    );
  }

  // ── Administration ─────────────────────────────────────────────────────────

  /**
   * Creates the Cognito user and returns its `sub`. With an email, Cognito emails
   * an invitation (with the given temporary password, or a generated one).
   * Without an email the invitation is suppressed and `temporaryPassword` is required.
   */
  async adminCreateUser(input: CreateCognitoUserInput): Promise<string> {
    const attributes: AttributeType[] = [
      { Name: 'name', Value: input.fullName },
    ];
    if (input.email) {
      attributes.push(
        { Name: 'email', Value: input.email },
        { Name: 'email_verified', Value: 'true' },
      );
    }
    if (input.preferredUsername) {
      attributes.push({
        Name: 'preferred_username',
        Value: input.preferredUsername,
      });
    }
    if (!input.email && !input.temporaryPassword) {
      throw ApiError.badRequest(
        'VALIDATION_FAILED',
        'A temporary password is required when there is no email',
      );
    }

    const output = await this.call(() =>
      this.client.send(
        new AdminCreateUserCommand({
          UserPoolId: this.userPoolId,
          Username: input.username,
          UserAttributes: attributes,
          TemporaryPassword: input.temporaryPassword,
          ...(input.email
            ? { DesiredDeliveryMediums: ['EMAIL'] }
            : { MessageAction: 'SUPPRESS' }),
        }),
      ),
    );
    const sub = output.User?.Attributes?.find(
      (attribute) => attribute.Name === 'sub',
    )?.Value;
    if (!sub) {
      throw new ApiError(
        HttpStatus.BAD_GATEWAY,
        'IDENTITY_PROVIDER_ERROR',
        'Cognito did not return a user id',
      );
    }
    return sub;
  }

  /** Deletes a Cognito user. A user that does not exist counts as deleted. */
  async adminDeleteUser(username: string): Promise<void> {
    try {
      await this.client.send(
        new AdminDeleteUserCommand({
          UserPoolId: this.userPoolId,
          Username: username,
        }),
      );
    } catch (error) {
      if (isCognitoError(error, 'UserNotFoundException')) return;
      throw mapCognitoError(error);
    }
  }

  async adminDisableUser(username: string): Promise<void> {
    await this.call(() =>
      this.client.send(
        new AdminDisableUserCommand({
          UserPoolId: this.userPoolId,
          Username: username,
        }),
      ),
    );
  }

  async adminEnableUser(username: string): Promise<void> {
    await this.call(() =>
      this.client.send(
        new AdminEnableUserCommand({
          UserPoolId: this.userPoolId,
          Username: username,
        }),
      ),
    );
  }

  /** Invalidates all refresh tokens of the user. Access tokens expire within 15 minutes. */
  async adminSignOutEverywhere(username: string): Promise<void> {
    await this.call(() =>
      this.client.send(
        new AdminUserGlobalSignOutCommand({
          UserPoolId: this.userPoolId,
          Username: username,
        }),
      ),
    );
  }

  /** Sets a temporary password that must be changed at the next sign-in. */
  async adminSetTemporaryPassword(
    username: string,
    temporaryPassword: string,
  ): Promise<void> {
    await this.call(() =>
      this.client.send(
        new AdminSetUserPasswordCommand({
          UserPoolId: this.userPoolId,
          Username: username,
          Password: temporaryPassword,
          Permanent: false,
        }),
      ),
    );
  }

  /** Emails a reset code. The user completes the reset with the forgot-password form. */
  async adminResetPassword(username: string): Promise<void> {
    await this.call(() =>
      this.client.send(
        new AdminResetUserPasswordCommand({
          UserPoolId: this.userPoolId,
          Username: username,
        }),
      ),
    );
  }

  async adminUpdateFullName(username: string, fullName: string): Promise<void> {
    await this.call(() =>
      this.client.send(
        new AdminUpdateUserAttributesCommand({
          UserPoolId: this.userPoolId,
          Username: username,
          UserAttributes: [{ Name: 'name', Value: fullName }],
        }),
      ),
    );
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  private secretHash(username: string): string {
    return computeSecretHash(username, this.clientId, this.clientSecret);
  }

  private async call<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      throw mapCognitoError(error);
    }
  }

  private toSignInResult(
    output: InitiateAuthCommandOutput,
  ): CognitoSignInResult {
    const result = output.AuthenticationResult;
    if (result?.AccessToken && result.RefreshToken) {
      return {
        type: 'tokens',
        accessToken: result.AccessToken,
        refreshToken: result.RefreshToken,
        expiresIn: result.ExpiresIn ?? 900,
      };
    }
    if (output.ChallengeName === 'NEW_PASSWORD_REQUIRED' && output.Session) {
      return {
        type: 'new_password_required',
        session: output.Session,
        username: output.ChallengeParameters?.['USER_ID_FOR_SRP'] ?? '',
      };
    }
    this.logger.error(
      `Unsupported Cognito challenge: ${output.ChallengeName ?? 'none'}`,
    );
    throw new ApiError(
      HttpStatus.BAD_GATEWAY,
      'IDENTITY_PROVIDER_ERROR',
      'Unsupported sign-in challenge',
    );
  }
}
