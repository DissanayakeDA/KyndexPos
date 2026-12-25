import { isLogoPicture } from './logo-check';

const dataUrl = (type: string, bytes: number[]) =>
  `data:image/${type};base64,${Buffer.from(bytes).toString('base64')}`;

const padding = new Array(16).fill(0);
const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...padding];
const jpeg = [0xff, 0xd8, 0xff, 0xe0, ...padding];
const webp = [
  ...Buffer.from('RIFF'),
  0x24,
  0,
  0,
  0,
  ...Buffer.from('WEBP'),
  ...padding,
];

describe('isLogoPicture', () => {
  it('takes pictures that are what they say', () => {
    expect(isLogoPicture(dataUrl('png', png))).toBe(true);
    expect(isLogoPicture(dataUrl('jpeg', jpeg))).toBe(true);
    expect(isLogoPicture(dataUrl('webp', webp))).toBe(true);
  });

  it('refuses a picture labelled as another kind', () => {
    expect(isLogoPicture(dataUrl('png', jpeg))).toBe(false);
    expect(isLogoPicture(dataUrl('jpeg', webp))).toBe(false);
  });

  it('refuses anything else', () => {
    expect(isLogoPicture(dataUrl('png', [0x89, 0x50]))).toBe(false);
    expect(
      isLogoPicture(
        `data:image/png;base64,${Buffer.from('<svg onload="x()">').toString('base64')}`,
      ),
    ).toBe(false);
    expect(isLogoPicture('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
  });
});
