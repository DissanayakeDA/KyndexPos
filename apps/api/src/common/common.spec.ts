import {
  createUserRequestSchema,
  loginRequestSchema,
} from '@kyndex-pos/shared-contracts';
import { ApiError } from './errors/api-error';
import { mapDatabaseError } from './errors/db-errors';
import { ZodValidationPipe } from './validation/zod-validation.pipe';

describe('ZodValidationPipe', () => {
  it('returns parsed, normalised data', () => {
    const pipe = new ZodValidationPipe(loginRequestSchema);

    expect(
      pipe.transform({ identifier: '  Owner@Shop.LK ', password: 'x' }),
    ).toEqual({
      identifier: 'owner@shop.lk',
      password: 'x',
    });
  });

  it('throws VALIDATION_FAILED with field paths', () => {
    const pipe = new ZodValidationPipe(createUserRequestSchema);

    try {
      pipe.transform({ role: 'cashier', fullName: 'Nimal', username: 'nimal' });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      const body = (error as ApiError).getResponse() as {
        code: string;
        details: { path: string }[];
      };
      expect(body.code).toBe('VALIDATION_FAILED');
      expect(body.details.map((issue) => issue.path)).toContain(
        'temporaryPassword',
      );
    }
  });
});

describe('mapDatabaseError', () => {
  it('maps unique violations, including when wrapped by Drizzle', () => {
    const pgError = Object.assign(new Error('duplicate'), {
      code: '23505',
      constraint: 'users_username_key',
    });
    const wrapped = Object.assign(new Error('Failed query'), {
      cause: pgError,
    });

    const result = mapDatabaseError(wrapped) as ApiError;

    expect(result).toBeInstanceOf(ApiError);
    expect(result.code).toBe('USER_USERNAME_TAKEN');
    expect(result.getStatus()).toBe(409);
  });

  it('leaves unknown errors alone', () => {
    const error = new Error('other');

    expect(mapDatabaseError(error)).toBe(error);
  });
});
