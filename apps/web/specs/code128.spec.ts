import { CODE128_PATTERNS, code128, code128Symbols } from '../src/lib/code128';

const modules = (widths: readonly number[]) =>
  widths.reduce((sum, width) => sum + width, 0);

describe('code 128', () => {
  it('has a distinct 11-module pattern for every symbol', () => {
    expect(CODE128_PATTERNS).toHaveLength(107);
    expect(new Set(CODE128_PATTERNS).size).toBe(107);
    CODE128_PATTERNS.slice(0, 106).forEach((pattern) => {
      expect(pattern).toMatch(/^[1-4]{6}$/);
      expect(modules([...pattern].map(Number))).toBe(11);
    });
    expect(modules([...CODE128_PATTERNS[106]].map(Number))).toBe(13);
  });

  it('packs pairs of digits in code set C, with the check symbol', () => {
    // Start C, 00, 00, 14, then (105 + 0×1 + 0×2 + 14×3) mod 103 = 44, stop.
    expect(code128Symbols('000014')).toEqual([105, 0, 0, 14, 44, 106]);
  });

  it('uses code set B for anything else', () => {
    // Start B, "A" = 33, "1" = 17: (104 + 33×1 + 17×2) mod 103 = 68.
    expect(code128Symbols('A1')).toEqual([104, 33, 17, 68, 106]);
    // An odd number of digits does not fit set C.
    expect(code128Symbols('1234567')[0]).toBe(104);
  });

  it('starts and ends with a bar, and is as wide as its symbols', () => {
    const widths = code128('000014');
    // Bars are at even places: an odd count means bar … bar.
    expect(widths.length % 2).toBe(1);
    expect(modules(widths)).toBe(5 * 11 + 13);
  });

  it('refuses text a scanner could not read back', () => {
    expect(() => code128('')).toThrow();
    expect(() => code128('බිල')).toThrow();
  });
});
