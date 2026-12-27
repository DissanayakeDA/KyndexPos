import { RECEIPT_LOGO_MAX_LENGTH } from '@kyndex-pos/shared-contracts';

/** The form's logo field: this leaves the logo as it is; empty takes it off. */
export const KEEP_LOGO = 'keep';

/** Twice the size it prints at, so it stays sharp on a 203 dpi printer. */
const MAX_WIDTH = 512;
const MAX_HEIGHT = 192;
const TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/**
 * Makes a picture into a receipt logo, in the browser: small, grey on white
 * (receipt printers print black and white), as a data URL the API will take.
 * Throws an error with a message for the admin when it cannot.
 */
export async function shrinkLogo(file: File): Promise<string> {
  if (!TYPES.includes(file.type))
    throw new Error('Choose a PNG, JPEG or WebP picture');
  if (file.size > 10 * 1024 * 1024)
    throw new Error('Choose a picture under 10 MB');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('That picture could not be opened');
  }
  const scale = Math.min(
    1,
    MAX_WIDTH / bitmap.width,
    MAX_HEIGHT / bitmap.height,
  );
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot prepare the picture');
  // Transparent parts print as paper: white.
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const image = context.getImageData(0, 0, width, height);
  const { data } = image;
  for (let index = 0; index < data.length; index += 4) {
    const grey = Math.round(
      0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2],
    );
    data[index] = grey;
    data[index + 1] = grey;
    data[index + 2] = grey;
  }
  context.putImageData(image, 0, 0);

  // PNG keeps lines and lettering sharp; JPEG is smaller for photos.
  let url = canvas.toDataURL('image/png');
  if (url.length > RECEIPT_LOGO_MAX_LENGTH)
    url = canvas.toDataURL('image/jpeg', 0.85);
  if (url.length > RECEIPT_LOGO_MAX_LENGTH)
    throw new Error('That picture has too much detail. Choose a simpler one');
  return url;
}
