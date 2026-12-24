import { HttpStatus, Logger } from '@nestjs/common';
import { ApiError } from '../../../common/errors/api-error';

const logger = new Logger('Cognito');

/** Translates AWS Cognito SDK errors into API errors. Never reveals whether an account exists. */
export function mapCognitoError(error: unknown): Error {
  if (error instanceof ApiError) return error;

  const name = (error as { name?: string })?.name ?? 'UnknownError';
  const message = (error as { message?: string })?.message ?? '';

  switch (name) {
    case 'NotAuthorizedException':
      // A server misconfiguration (wrong COGNITO_CLIENT_SECRET or client), not a user mistake.
      if (/secret hash|client .*secret/i.test(message)) {
        logger.error(
          `Cognito rejected the app client credentials: ${message}. Check COGNITO_CLIENT_ID and COGNITO_CLIENT_SECRET.`,
        );
        return new ApiError(
          HttpStatus.BAD_GATEWAY,
          'IDENTITY_PROVIDER_ERROR',
          'Sign-in is temporarily unavailable. Try again shortly.',
        );
      }
      if (/disabled/i.test(message)) {
        return ApiError.forbidden(
          'AUTH_ACCOUNT_DISABLED',
          'This account has been disabled',
        );
      }
      if (/attempts exceeded/i.test(message)) {
        return new ApiError(
          HttpStatus.TOO_MANY_REQUESTS,
          'TOO_MANY_REQUESTS',
          'Too many failed attempts. Wait a few minutes and try again.',
        );
      }
      if (/temporary password has expired/i.test(message)) {
        return ApiError.forbidden(
          'AUTH_PASSWORD_RESET_REQUIRED',
          'Your temporary password has expired. Ask an administrator to reset it.',
        );
      }
      if (/session|refresh token|revoked|expired/i.test(message)) {
        return ApiError.unauthorized(
          'AUTH_SESSION_EXPIRED',
          'Your session has expired. Please sign in again.',
        );
      }
      return ApiError.unauthorized(
        'AUTH_INVALID_CREDENTIALS',
        'Incorrect email/username or password',
      );
    case 'UserNotFoundException':
      return ApiError.unauthorized(
        'AUTH_INVALID_CREDENTIALS',
        'Incorrect email/username or password',
      );
    case 'PasswordResetRequiredException':
      return ApiError.forbidden(
        'AUTH_PASSWORD_RESET_REQUIRED',
        'A password reset is required. Check your email for a reset code.',
      );
    case 'InvalidPasswordException':
      return ApiError.badRequest(
        'AUTH_INVALID_PASSWORD',
        message.replace(/^Password does not conform to policy: /, '') ||
          'Password does not meet the requirements',
      );
    case 'CodeMismatchException':
      return ApiError.badRequest(
        'AUTH_INVALID_CODE',
        'The verification code is incorrect',
      );
    case 'ExpiredCodeException':
      return ApiError.badRequest(
        'AUTH_CODE_EXPIRED',
        'The verification code has expired. Request a new one.',
      );
    case 'AliasExistsException':
    case 'UsernameExistsException':
      return /email/i.test(message)
        ? ApiError.conflict(
            'USER_EMAIL_TAKEN',
            'An account with this email already exists',
          )
        : ApiError.conflict(
            'USER_USERNAME_TAKEN',
            'This username is already taken',
          );
    case 'TooManyRequestsException':
    case 'LimitExceededException':
    case 'TooManyFailedAttemptsException':
      return new ApiError(
        HttpStatus.TOO_MANY_REQUESTS,
        'TOO_MANY_REQUESTS',
        'Too many requests. Try again later.',
      );
    case 'InvalidParameterException':
      return ApiError.badRequest(
        'VALIDATION_FAILED',
        message || 'Invalid request',
      );
    case 'CodeDeliveryFailureException':
      return new ApiError(
        HttpStatus.BAD_GATEWAY,
        'IDENTITY_PROVIDER_ERROR',
        'The email could not be delivered',
      );
    default:
      logger.error(`Unexpected Cognito error ${name}: ${message}`);
      return new ApiError(
        HttpStatus.BAD_GATEWAY,
        'IDENTITY_PROVIDER_ERROR',
        'The identity provider is unavailable. Try again shortly.',
        undefined,
        { cause: error },
      );
  }
}

export function isCognitoError(error: unknown, ...names: string[]): boolean {
  return names.includes((error as { name?: string })?.name ?? '');
}
