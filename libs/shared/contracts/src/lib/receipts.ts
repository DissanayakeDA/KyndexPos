import { z } from 'zod';

/*
 * What a shop prints on its bills: its logo, name, address and phone at the
 * top, a greeting at the bottom, and the language of the labels. Set by the
 * shop's admin; every bill and slip printed afterwards uses them, duplicates
 * included.
 */

export const RECEIPT_LANGUAGES = ['si', 'en'] as const;
export type ReceiptLanguage = (typeof RECEIPT_LANGUAGES)[number];

export const RECEIPT_LANGUAGE_LABELS: Record<ReceiptLanguage, string> = {
  si: 'සිංහල',
  en: 'English',
};

/**
 * The name a bill prints for each item: the product's Sinhala name where it
 * has one (the others print their name), or always the product's name.
 */
export const RECEIPT_ITEM_NAMES = ['sinhala', 'product'] as const;
export type ReceiptItemNames = (typeof RECEIPT_ITEM_NAMES)[number];

export const RECEIPT_ITEM_NAME_LABELS: Record<ReceiptItemNames, string> = {
  sinhala: 'Sinhala names',
  product: 'Product names',
};

/** Printed at the bottom when the shop has not written its own greeting. */
export const DEFAULT_RECEIPT_GREETINGS: Record<ReceiptLanguage, string> = {
  si: 'ස්තූතියි, නැවත එන්න.',
  en: 'Thank you, come again!',
};

/** Logos are made small in the browser first: about 150 KB at most. */
export const RECEIPT_LOGO_MAX_LENGTH = 200_000;
export const RECEIPT_ADDRESS_MAX_LINES = 3;
export const RECEIPT_GREETING_MAX_LINES = 2;

const LOGO_PATTERN =
  /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

/** Each line trimmed, blank lines dropped, Windows line ends made plain. */
function tidyLines(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

const linesOf = (value: string) => (value ? value.split('\n').length : 0);

/** A picture as a data URL: PNG, JPEG or WebP. */
export const receiptLogoSchema = z
  .string('Choose a picture')
  .max(RECEIPT_LOGO_MAX_LENGTH, 'The logo is too big. Choose a smaller picture')
  .regex(LOGO_PATTERN, 'Use a PNG, JPEG or WebP picture');

export const updateReceiptSettingsRequestSchema = z.object({
  /** Empty prints the shop's name. */
  name: z.string('Enter the name').trim().max(60, 'At most 60 characters'),
  address: z
    .string('Enter the address')
    .max(400)
    .transform(tidyLines)
    .refine((value) => value.length <= 200, 'At most 200 characters')
    .refine(
      (value) => linesOf(value) <= RECEIPT_ADDRESS_MAX_LINES,
      `At most ${RECEIPT_ADDRESS_MAX_LINES} lines`,
    ),
  phone: z
    .string('Enter the phone number')
    .trim()
    .max(60, 'At most 60 characters'),
  /** Empty prints the default greeting of the language. */
  greeting: z
    .string('Enter the greeting')
    .max(300)
    .transform(tidyLines)
    .refine((value) => value.length <= 120, 'At most 120 characters')
    .refine(
      (value) => linesOf(value) <= RECEIPT_GREETING_MAX_LINES,
      `At most ${RECEIPT_GREETING_MAX_LINES} lines`,
    ),
  language: z.enum(RECEIPT_LANGUAGES, 'Choose a language'),
  itemNames: z.enum(RECEIPT_ITEM_NAMES, 'Choose which names to print'),
  /** A new logo; null takes the logo off; left out keeps the one there is. */
  logo: receiptLogoSchema.nullable().optional(),
});
export type UpdateReceiptSettingsRequest = z.infer<
  typeof updateReceiptSettingsRequestSchema
>;

export const receiptSettingsQuerySchema = z.object({
  /** For a super admin: whose settings. Shop staff always get their own shop's. */
  shopId: z.uuid('Choose a shop').optional(),
});
export type ReceiptSettingsQuery = z.infer<typeof receiptSettingsQuerySchema>;

/** A shop's receipt settings as saved. Empty texts mean "the default". */
export interface ReceiptSettings {
  shopId: string;
  shopName: string;
  name: string;
  address: string;
  phone: string;
  greeting: string;
  language: ReceiptLanguage;
  itemNames: ReceiptItemNames;
  /** A data URL, or null for no logo. */
  logo: string | null;
  /** Null until the admin first saves them. */
  updatedAt: string | null;
}

/** Settings for a shop that has not saved any yet. */
export function defaultReceiptSettings(shop: {
  id: string;
  name: string;
}): ReceiptSettings {
  return {
    shopId: shop.id,
    shopName: shop.name,
    name: '',
    address: '',
    phone: '',
    greeting: '',
    language: 'si',
    itemNames: 'sinhala',
    logo: null,
    updatedAt: null,
  };
}

/**
 * What a receipt prints at the top and the bottom, and which names it prints
 * for the items. Defaults filled in.
 */
export interface ReceiptHeading {
  logo: string | null;
  name: string;
  addressLines: string[];
  phone: string;
  greetingLines: string[];
  language: ReceiptLanguage;
  itemNames: ReceiptItemNames;
}

export function receiptHeading(settings: ReceiptSettings): ReceiptHeading {
  const split = (value: string) =>
    tidyLines(value)
      .split('\n')
      .filter((line) => line !== '');
  return {
    logo: settings.logo,
    name: settings.name.trim() || settings.shopName,
    addressLines: split(settings.address),
    phone: settings.phone.trim(),
    greetingLines: split(
      settings.greeting || DEFAULT_RECEIPT_GREETINGS[settings.language],
    ),
    language: settings.language,
    itemNames: settings.itemNames,
  };
}

/**
 * The name a bill prints for an item: its Sinhala name, when the shop prints
 * those and the item has one; otherwise its name.
 */
export function printedItemName(
  heading: Pick<ReceiptHeading, 'itemNames'>,
  item: { productName: string; productSinhalaName?: string | null },
): string {
  return heading.itemNames === 'sinhala' && item.productSinhalaName
    ? item.productSinhalaName
    : item.productName;
}
