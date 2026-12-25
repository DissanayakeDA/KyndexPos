/**
 * Whether a logo data URL holds the kind of picture it says it does. The
 * request schema checks the shape; this checks the bytes, so nothing but a
 * PNG, JPEG or WebP picture is ever stored and sent to the till.
 */
export function isLogoPicture(dataUrl: string): boolean {
  const match = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(dataUrl);
  if (!match) return false;
  const [, type, base64] = match;
  const bytes = Buffer.from(base64, 'base64');
  // A picture this small is no picture.
  if (bytes.length < 16) return false;
  const starts = (...expected: number[]) =>
    expected.every((byte, index) => bytes[index] === byte);
  switch (type) {
    case 'png':
      return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case 'jpeg':
      return starts(0xff, 0xd8, 0xff);
    case 'webp':
      return (
        bytes.toString('latin1', 0, 4) === 'RIFF' &&
        bytes.toString('latin1', 8, 12) === 'WEBP'
      );
    default:
      return false;
  }
}
