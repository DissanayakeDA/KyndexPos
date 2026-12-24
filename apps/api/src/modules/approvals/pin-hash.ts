import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

/*
 * Approval PINs are stored as scrypt hashes: "scrypt$N$r$p$salt$hash", salt
 * and hash in base64. The settings travel with the hash, so they can be raised
 * later without breaking PINs already set.
 *
 * A 4 to 6 digit PIN is short, so the hash only slows down someone who has a
 * copy of the database. At the till, guessing is stopped by the lock after a
 * few wrong tries.
 */

const COST = 2 ** 15;
const BLOCK_SIZE = 8;
const PARALLELISM = 1;
const KEY_LENGTH = 32;
const SALT_LENGTH = 16;

interface Settings {
  N: number;
  r: number;
  p: number;
}

function derive(
  pin: string,
  salt: Buffer,
  settings: Settings,
): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(
      pin,
      salt,
      KEY_LENGTH,
      { ...settings, maxmem: 256 * settings.N * settings.r },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
}

export async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const key = await derive(pin, salt, {
    N: COST,
    r: BLOCK_SIZE,
    p: PARALLELISM,
  });
  return [
    'scrypt',
    COST,
    BLOCK_SIZE,
    PARALLELISM,
    salt.toString('base64'),
    key.toString('base64'),
  ].join('$');
}

/** True when the PIN matches. False for a wrong PIN or a hash it cannot read. */
export async function verifyPin(pin: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const settings = { N: Number(n), r: Number(r), p: Number(p) };
  if (![settings.N, settings.r, settings.p].every(Number.isSafeInteger))
    return false;
  const expected = Buffer.from(hash, 'base64');
  try {
    const actual = await derive(pin, Buffer.from(salt, 'base64'), settings);
    return (
      actual.length === expected.length && timingSafeEqual(actual, expected)
    );
  } catch {
    return false;
  }
}
