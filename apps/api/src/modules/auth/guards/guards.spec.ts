import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { resolvePermissions, type Role } from '@kyndex-pos/shared-contracts';
import { ApiError } from '../../../common/errors/api-error';
import { Public, RequirePermissions } from '../decorators';
import type { AuthenticatedRequest, Principal } from '../principal';
import type { PrincipalService } from '../principal.service';
import type { TokenVerifierService } from '../token-verifier.service';
import { extractBearerToken, JwtAuthGuard } from './jwt-auth.guard';
import { PermissionsGuard } from './permissions.guard';

// Decorated fixtures: the guards read metadata from these, as Nest would.
@RequirePermissions('users:read')
class UsersFixture {
  @RequirePermissions('users:manage')
  manage() {
    return 'manage';
  }

  list() {
    return 'list';
  }
}

class OpenFixture {
  @Public()
  open() {
    return 'open';
  }

  anyone() {
    return 'anyone';
  }
}

function contextFor(
  cls: object,
  handler: (...args: never[]) => unknown,
  request: Partial<AuthenticatedRequest>,
) {
  return {
    getClass: () => cls,
    getHandler: () => handler,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function principalFor(role: Role, granted: string[] = []): Principal {
  return {
    userId: 'u1',
    cognitoSub: 'sub-1',
    role,
    shopId: role === 'super_admin' ? null : 'shop-1',
    fullName: 'Test',
    permissions: new Set(resolvePermissions(role, granted)),
  };
}

async function errorCode(run: () => unknown): Promise<string | undefined> {
  try {
    await run();
  } catch (error) {
    return error instanceof ApiError
      ? `${error.getStatus()}:${error.code}`
      : 'non-api-error';
  }
  return undefined;
}

describe('PermissionsGuard', () => {
  const guard = new PermissionsGuard(new Reflector());

  it('combines controller and handler requirements', async () => {
    const admin = principalFor('admin');
    const cashier = principalFor('cashier');

    expect(
      guard.canActivate(
        contextFor(UsersFixture, UsersFixture.prototype.manage, {
          principal: admin,
        }),
      ),
    ).toBe(true);
    expect(
      await errorCode(() =>
        guard.canActivate(
          contextFor(UsersFixture, UsersFixture.prototype.list, {
            principal: cashier,
          }),
        ),
      ),
    ).toBe('403:FORBIDDEN');
  });

  it('lets super admins through everything', () => {
    expect(
      guard.canActivate(
        contextFor(UsersFixture, UsersFixture.prototype.manage, {
          principal: principalFor('super_admin'),
        }),
      ),
    ).toBe(true);
  });

  it('allows routes without requirements', () => {
    expect(
      guard.canActivate(
        contextFor(OpenFixture, OpenFixture.prototype.anyone, {}),
      ),
    ).toBe(true);
  });

  it('fails closed when a protected route has no principal', async () => {
    expect(
      await errorCode(() =>
        guard.canActivate(
          contextFor(UsersFixture, UsersFixture.prototype.list, {}),
        ),
      ),
    ).toBe('401:UNAUTHENTICATED');
  });
});

describe('JwtAuthGuard', () => {
  const principal = principalFor('cashier');
  const verifyAccessToken = vi.fn();
  const resolve = vi.fn();
  const guard = new JwtAuthGuard(
    new Reflector(),
    { verifyAccessToken } as unknown as TokenVerifierService,
    { resolve } as unknown as PrincipalService,
  );

  beforeEach(() => {
    verifyAccessToken
      .mockReset()
      .mockResolvedValue({ sub: 'sub-1', username: 'u1', exp: 0 });
    resolve.mockReset().mockResolvedValue(principal);
  });

  it('skips public routes without touching the token', async () => {
    const result = await guard.canActivate(
      contextFor(OpenFixture, OpenFixture.prototype.open, { headers: {} }),
    );

    expect(result).toBe(true);
    expect(verifyAccessToken).not.toHaveBeenCalled();
  });

  it('rejects requests without a bearer token', async () => {
    expect(
      await errorCode(() =>
        guard.canActivate(
          contextFor(OpenFixture, OpenFixture.prototype.anyone, {
            headers: {},
          }),
        ),
      ),
    ).toBe('401:UNAUTHENTICATED');
  });

  it('attaches the principal for a valid token', async () => {
    const request: Partial<AuthenticatedRequest> = {
      headers: { authorization: 'Bearer abc.def.ghi' },
    };

    await guard.canActivate(
      contextFor(OpenFixture, OpenFixture.prototype.anyone, request),
    );

    expect(verifyAccessToken).toHaveBeenCalledWith('abc.def.ghi');
    expect(resolve).toHaveBeenCalledWith('sub-1');
    expect(request.principal).toBe(principal);
    expect(request.accessToken).toBe('abc.def.ghi');
  });

  it('propagates authorization failures such as a disabled account', async () => {
    resolve.mockRejectedValue(
      ApiError.forbidden('AUTH_ACCOUNT_DISABLED', 'disabled'),
    );

    expect(
      await errorCode(() =>
        guard.canActivate(
          contextFor(OpenFixture, OpenFixture.prototype.anyone, {
            headers: { authorization: 'Bearer t' },
          }),
        ),
      ),
    ).toBe('403:AUTH_ACCOUNT_DISABLED');
  });

  it('parses bearer headers strictly', () => {
    expect(extractBearerToken('Bearer abc')).toBe('abc');
    expect(extractBearerToken('bearer abc')).toBe('abc');
    expect(extractBearerToken('Basic abc')).toBeNull();
    expect(extractBearerToken('Bearer')).toBeNull();
    expect(extractBearerToken(undefined)).toBeNull();
  });
});
