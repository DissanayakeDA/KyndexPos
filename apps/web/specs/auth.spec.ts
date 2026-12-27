import {
  ROLE_DEFAULT_PERMISSIONS,
  resolvePermissions,
} from '@kyndex-pos/shared-contracts';
import {
  clearSessionCookies,
  COOKIE,
  type CookieOptions,
  readChallengeCookie,
  safeRedirectPath,
  secondsUntilExpiry,
  writeSessionCookies,
} from '../src/lib/auth/cookies';
import { safeValues } from '../src/lib/forms';
import { navigationFor } from '../src/lib/navigation';

function fakeJwt(payload: Record<string, unknown>): string {
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'none' })}.${encode(payload)}.signature`;
}

function memoryStore() {
  const values = new Map<string, { value: string; options?: CookieOptions }>();
  return {
    values,
    set: (name: string, value: string, options?: CookieOptions) =>
      values.set(name, { value, options }),
    delete: (name: string) => values.delete(name),
  };
}

describe('safeRedirectPath', () => {
  it.each(['/dashboard', '/users/123?tab=permissions', '/'])(
    'allows same-site path %s',
    (path) => {
      expect(safeRedirectPath(path)).toBe(path);
    },
  );

  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    'javascript:alert(1)',
    '',
    undefined,
    42,
  ])('rejects %s', (value) => {
    expect(safeRedirectPath(value)).toBe('/dashboard');
  });
});

describe('secondsUntilExpiry', () => {
  it('reads exp from the token payload', () => {
    const exp = Math.floor(Date.now() / 1000) + 600;
    const seconds = secondsUntilExpiry(fakeJwt({ exp }));
    expect(seconds).toBeGreaterThan(595);
    expect(seconds).toBeLessThanOrEqual(600);
  });

  it.each([undefined, '', 'not-a-jwt', fakeJwt({})])(
    'returns 0 for %s',
    (token) => {
      expect(secondsUntilExpiry(token)).toBe(0);
    },
  );
});

describe('session cookies', () => {
  it('writes httpOnly cookies with the token lifetimes and clears them all', () => {
    const store = memoryStore();
    writeSessionCookies(store, {
      accessToken: 'at',
      refreshToken: 'rt',
      expiresIn: 900,
      username: 'u-1',
    });

    expect(store.values.get(COOKIE.accessToken)).toMatchObject({
      value: 'at',
      options: { httpOnly: true, maxAge: 900 },
    });
    expect(store.values.get(COOKIE.refreshToken)?.options).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
    });
    expect(store.values.get(COOKIE.username)?.value).toBe('u-1');

    clearSessionCookies(store);
    expect(store.values.size).toBe(0);
  });

  it('keeps the existing refresh token when a refresh returns none', () => {
    const store = memoryStore();
    store.set(COOKIE.refreshToken, 'old');
    writeSessionCookies(store, {
      accessToken: 'at2',
      expiresIn: 900,
      username: 'u-1',
    });
    expect(store.values.get(COOKIE.refreshToken)?.value).toBe('old');
  });
});

describe('readChallengeCookie', () => {
  it('parses a valid challenge', () => {
    const value = JSON.stringify({
      username: 'u-1',
      session: 's',
      identifier: 'kim',
    });
    expect(readChallengeCookie(value)).toEqual({
      username: 'u-1',
      session: 's',
      identifier: 'kim',
    });
  });

  it.each([undefined, '', '{', '{"username":1}', '[]'])(
    'rejects %s',
    (value) => {
      expect(readChallengeCookie(value)).toBeNull();
    },
  );
});

describe('navigationFor', () => {
  const shop = { id: 'shop-1', name: 'Test shop', slug: 'test-shop' };
  const hrefs = (
    permissions: ReturnType<typeof resolvePermissions>,
    atShop = true,
  ) =>
    navigationFor({ permissions, shop: atShop ? shop : null }).flatMap(
      (section) => section.items.map((item) => item.href),
    );

  it('shows a cashier the dashboard, billing, sales, cash in and out, shifts, customers, catalogue, stock history and account', () => {
    expect(hrefs(resolvePermissions('cashier'))).toEqual([
      '/dashboard',
      '/pos',
      '/sales',
      '/cash',
      '/shifts',
      '/customers',
      '/products',
      '/categories',
      '/stock',
      '/account',
    ]);
  });

  it('shows a cashier the analysis once they may view it', () => {
    expect(hrefs(resolvePermissions('cashier', ['reports:read']))).toContain(
      '/analysis',
    );
  });

  it('shows an admin the analysis, goods received, suppliers, staff and receipt settings but not shops or audit logs', () => {
    expect(hrefs(resolvePermissions('admin'))).toEqual([
      '/dashboard',
      '/analysis',
      '/pos',
      '/sales',
      '/cash',
      '/shifts',
      '/customers',
      '/products',
      '/categories',
      '/grn',
      '/suppliers',
      '/stock',
      '/users',
      '/receipt-settings',
      '/account',
    ]);
  });

  it('shows a super admin everything but the settings of a shop', () => {
    expect(hrefs([...ROLE_DEFAULT_PERMISSIONS.super_admin], false)).toEqual([
      '/dashboard',
      '/analysis',
      '/pos',
      '/sales',
      '/cash',
      '/shifts',
      '/customers',
      '/products',
      '/categories',
      '/grn',
      '/suppliers',
      '/stock',
      '/users',
      '/shops',
      '/audit-logs',
      '/account',
    ]);
  });
});

describe('safeValues', () => {
  it('never keeps passwords or codes for re-rendering', () => {
    expect(
      safeValues({
        identifier: 'kim',
        password: 'secret',
        temporaryPassword: 'x',
        code: '123456',
        empty: undefined,
      }),
    ).toEqual({ identifier: 'kim' });
  });
});
