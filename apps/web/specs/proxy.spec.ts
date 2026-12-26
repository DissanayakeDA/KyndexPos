// @vitest-environment node
import { NextRequest } from 'next/server';
import { proxy } from '../src/proxy';

/** An unsigned token: the proxy only reads `exp`, the API verifies signatures. */
function token(secondsFromNow: number): string {
  const part = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + secondsFromNow;
  return `${part({ alg: 'none' })}.${part({ exp })}.x`;
}

const SIGNED_IN = `kx_at=${token(3600)}; kx_rt=refresh; kx_un=cashier`;
const EXPIRED = `kx_at=${token(-60)}; kx_rt=refresh; kx_un=cashier`;

function request(
  path: string,
  init: { method?: 'GET' | 'POST'; cookie?: string } = {},
): NextRequest {
  const headers: Record<string, string> = {};
  if (init.cookie) headers['cookie'] = init.cookie;
  // A Server Action: a POST to the page, with the action's id in a header.
  if (init.method === 'POST') headers['next-action'] = '40abc';
  return new NextRequest(new URL(path, 'http://localhost:3000'), {
    method: init.method ?? 'GET',
    headers,
  });
}

const passedThrough = (response: Response) =>
  response.headers.get('x-middleware-next') === '1';

describe('proxy', () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('no network in tests'));
  });
  afterEach(() => vi.restoreAllMocks());

  describe('page loads', () => {
    it('sends signed-out users to sign in, remembering the page', async () => {
      const response = await proxy(request('/sales?page=2'));
      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toBe(
        'http://localhost:3000/login?next=%2Fsales%3Fpage%3D2',
      );
    });

    it('sends signed-in users from the sign-in page to the app', async () => {
      const response = await proxy(request('/login', { cookie: SIGNED_IN }));
      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toBe(
        'http://localhost:3000/dashboard',
      );
    });

    it('lets signed-in users open app pages', async () => {
      const response = await proxy(request('/sales', { cookie: SIGNED_IN }));
      expect(passedThrough(response)).toBe(true);
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });

  describe('Server Actions are never redirected', () => {
    it('lets the sign-in form submit while an old session is still in the cookies', async () => {
      const response = await proxy(
        request('/login', { method: 'POST', cookie: SIGNED_IN }),
      );
      expect(response.status).toBe(200);
      expect(passedThrough(response)).toBe(true);
    });

    it('does not refresh or change an old session while signing in', async () => {
      const response = await proxy(
        request('/login?next=%2Fsales', { method: 'POST', cookie: EXPIRED }),
      );
      expect(passedThrough(response)).toBe(true);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(response.headers.get('set-cookie')).toBeNull();
    });

    it('lets the first-password form submit too', async () => {
      const response = await proxy(
        request('/new-password', { method: 'POST', cookie: SIGNED_IN }),
      );
      expect(passedThrough(response)).toBe(true);
    });

    it('lets an action on an app page reach the API, which refuses it, when signed out', async () => {
      const response = await proxy(request('/sales', { method: 'POST' }));
      expect(response.status).toBe(200);
      expect(passedThrough(response)).toBe(true);
    });
  });
});
