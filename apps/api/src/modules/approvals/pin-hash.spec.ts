import { hashPin, verifyPin } from './pin-hash';

describe('approval PIN hashes', () => {
  it('accepts the PIN it was made from, and no other', async () => {
    const stored = await hashPin('482915');
    expect(stored).toMatch(/^scrypt\$32768\$8\$1\$[^$]+\$[^$]+$/);
    expect(stored).not.toContain('482915');
    await expect(verifyPin('482915', stored)).resolves.toBe(true);
    await expect(verifyPin('482916', stored)).resolves.toBe(false);
    await expect(verifyPin('48291', stored)).resolves.toBe(false);
  });

  it('salts every hash', async () => {
    const [first, second] = await Promise.all([
      hashPin('7350'),
      hashPin('7350'),
    ]);
    expect(first).not.toBe(second);
    await expect(verifyPin('7350', second)).resolves.toBe(true);
  });

  it('refuses hashes it cannot read', async () => {
    await expect(verifyPin('7350', '')).resolves.toBe(false);
    await expect(verifyPin('7350', 'plain$7350')).resolves.toBe(false);
    await expect(verifyPin('7350', 'scrypt$x$8$1$abc$def')).resolves.toBe(
      false,
    );
  });
});
