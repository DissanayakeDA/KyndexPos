import { Logger } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { ApiError } from '../../../common/errors/api-error';
import { mapCognitoError } from './cognito-errors';
import { computeSecretHash } from './cognito.service';

function cognitoError(name: string, message = '') {
  return Object.assign(new Error(message), { name });
}

function mapped(name: string, message = '') {
  const error = mapCognitoError(cognitoError(name, message)) as ApiError;
  return `${error.getStatus()}:${error.code}`;
}

describe('computeSecretHash', () => {
  it('matches the Cognito SECRET_HASH definition', () => {
    const expected = createHmac('sha256', 'secret')
      .update('alice' + 'client')
      .digest('base64');

    expect(computeSecretHash('alice', 'client', 'secret')).toBe(expected);
  });
});

describe('mapCognitoError', () => {
  beforeEach(() =>
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined),
  );
  afterEach(() => vi.restoreAllMocks());

  it('does not reveal whether an account exists', () => {
    expect(mapped('UserNotFoundException')).toBe(
      '401:AUTH_INVALID_CREDENTIALS',
    );
    expect(
      mapped('NotAuthorizedException', 'Incorrect username or password.'),
    ).toBe('401:AUTH_INVALID_CREDENTIALS');
  });

  it('distinguishes the NotAuthorizedException variants', () => {
    expect(mapped('NotAuthorizedException', 'User is disabled.')).toBe(
      '403:AUTH_ACCOUNT_DISABLED',
    );
    expect(mapped('NotAuthorizedException', 'Password attempts exceeded')).toBe(
      '429:TOO_MANY_REQUESTS',
    );
    expect(
      mapped(
        'NotAuthorizedException',
        'Invalid session for the user, session is expired.',
      ),
    ).toBe('401:AUTH_SESSION_EXPIRED');
    expect(
      mapped('NotAuthorizedException', 'Refresh Token has been revoked'),
    ).toBe('401:AUTH_SESSION_EXPIRED');
    expect(
      mapped(
        'NotAuthorizedException',
        'Temporary password has expired and must be reset by an administrator.',
      ),
    ).toBe('403:AUTH_PASSWORD_RESET_REQUIRED');
  });

  it('reports a wrong client secret as a server error, not a wrong password', () => {
    expect(
      mapped(
        'NotAuthorizedException',
        'Unable to verify secret hash for client 1example2client3id4abcdefgh',
      ),
    ).toBe('502:IDENTITY_PROVIDER_ERROR');
  });

  it('maps password, code and conflict errors', () => {
    expect(
      mapped(
        'InvalidPasswordException',
        'Password does not conform to policy: Password not long enough',
      ),
    ).toBe('400:AUTH_INVALID_PASSWORD');
    expect(mapped('CodeMismatchException')).toBe('400:AUTH_INVALID_CODE');
    expect(mapped('ExpiredCodeException')).toBe('400:AUTH_CODE_EXPIRED');
    expect(
      mapped(
        'AliasExistsException',
        'An account with the email already exists.',
      ),
    ).toBe('409:USER_EMAIL_TAKEN');
    expect(
      mapped(
        'AliasExistsException',
        'An account with the given preferred_username already exists.',
      ),
    ).toBe('409:USER_USERNAME_TAKEN');
    expect(mapped('PasswordResetRequiredException')).toBe(
      '403:AUTH_PASSWORD_RESET_REQUIRED',
    );
  });

  it('turns throttling and unknown errors into safe responses', () => {
    expect(mapped('TooManyRequestsException')).toBe('429:TOO_MANY_REQUESTS');
    expect(mapped('InternalErrorException', 'boom')).toBe(
      '502:IDENTITY_PROVIDER_ERROR',
    );
  });

  it('passes ApiErrors through unchanged', () => {
    const original = ApiError.notFound();

    expect(mapCognitoError(original)).toBe(original);
  });
});
