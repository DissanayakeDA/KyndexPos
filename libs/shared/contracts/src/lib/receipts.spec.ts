import {
  DEFAULT_RECEIPT_GREETINGS,
  defaultReceiptSettings,
  printedItemName,
  RECEIPT_LOGO_MAX_LENGTH,
  receiptHeading,
  updateReceiptSettingsRequestSchema,
} from './receipts';

const valid = {
  name: '  Yuro Prime Mart ',
  address: '15/B1, Senasungoda,\r\n\r\n  Pugoda  ',
  phone: '0740220141 / 0710824499',
  greeting: 'ස්තූතියි, නැවත එන්න.',
  language: 'si',
  itemNames: 'sinhala',
};

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

describe('receipt settings', () => {
  it('tidies the texts', () => {
    const parsed = updateReceiptSettingsRequestSchema.parse(valid);
    expect(parsed.name).toBe('Yuro Prime Mart');
    expect(parsed.address).toBe('15/B1, Senasungoda,\nPugoda');
    expect(parsed.logo).toBeUndefined();
  });

  it('limits the address and greeting to a few lines', () => {
    const result = updateReceiptSettingsRequestSchema.safeParse({
      ...valid,
      address: 'a\nb\nc\nd',
      greeting: 'one\ntwo\nthree',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path[0])).toEqual([
      'address',
      'greeting',
    ]);
  });

  it('takes a PNG, JPEG or WebP logo, or null to take it off', () => {
    const parse = (logo: unknown) =>
      updateReceiptSettingsRequestSchema.safeParse({ ...valid, logo }).success;
    expect(parse(PNG)).toBe(true);
    expect(parse('data:image/jpeg;base64,/9j/4AAQ')).toBe(true);
    expect(parse(null)).toBe(true);
    expect(parse('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(parse('https://example.com/logo.png')).toBe(false);
    expect(
      parse(`data:image/png;base64,${'A'.repeat(RECEIPT_LOGO_MAX_LENGTH)}`),
    ).toBe(false);
  });

  it('fills in the shop name and the greeting when left empty', () => {
    const shop = { id: 'shop-1', name: 'test-shop' };
    const heading = receiptHeading(defaultReceiptSettings(shop));
    expect(heading.name).toBe('test-shop');
    expect(heading.addressLines).toEqual([]);
    expect(heading.greetingLines).toEqual([DEFAULT_RECEIPT_GREETINGS.si]);

    const english = receiptHeading({
      ...defaultReceiptSettings(shop),
      name: 'Yuro Prime Mart',
      address: '15/B1, Senasungoda\nPugoda',
      language: 'en',
    });
    expect(english.name).toBe('Yuro Prime Mart');
    expect(english.addressLines).toEqual(['15/B1, Senasungoda', 'Pugoda']);
    expect(english.greetingLines).toEqual([DEFAULT_RECEIPT_GREETINGS.en]);
  });

  it('asks which names the bills print', () => {
    expect(
      updateReceiptSettingsRequestSchema.safeParse({
        ...valid,
        itemNames: undefined,
      }).error?.issues[0]?.message,
    ).toBe('Choose which names to print');
    expect(
      updateReceiptSettingsRequestSchema.parse({
        ...valid,
        itemNames: 'product',
      }).itemNames,
    ).toBe('product');
    // Shops that have not chosen print Sinhala names.
    expect(
      receiptHeading(
        defaultReceiptSettings({ id: 'shop-1', name: 'test-shop' }),
      ).itemNames,
    ).toBe('sinhala');
  });

  it('prints the Sinhala name of an item, where it has one', () => {
    const milk = {
      productName: 'Milk powder 400g',
      productSinhalaName: 'කිරිපිටි 400g',
    };
    const soap = { productName: 'Bath soap 100g', productSinhalaName: null };
    const sinhala = { itemNames: 'sinhala' } as const;
    expect(printedItemName(sinhala, milk)).toBe('කිරිපිටි 400g');
    expect(printedItemName(sinhala, soap)).toBe('Bath soap 100g');
    // An item kept from before Sinhala names: it has no such field at all.
    expect(printedItemName(sinhala, { productName: 'Sugar 1kg' })).toBe(
      'Sugar 1kg',
    );
    expect(printedItemName({ itemNames: 'product' }, milk)).toBe(
      'Milk powder 400g',
    );
  });
});
