'use client';

import { IconPhoto, IconTrash } from '@tabler/icons-react';
import { type ChangeEvent, useActionState, useRef, useState } from 'react';
import {
  DEFAULT_RECEIPT_GREETINGS,
  RECEIPT_ADDRESS_MAX_LINES,
  RECEIPT_GREETING_MAX_LINES,
  RECEIPT_ITEM_NAME_LABELS,
  RECEIPT_ITEM_NAMES,
  RECEIPT_LANGUAGE_LABELS,
  RECEIPT_LANGUAGES,
  type ReceiptItemNames,
  type ReceiptLanguage,
  type ReceiptSettings,
  type SaleDetail,
} from '@kyndex-pos/shared-contracts';
import {
  Field,
  FormMessages,
  initialFormState,
  SubmitButton,
} from '../../../components/form';
import { Receipt } from '../../../components/receipt';
import { saveReceiptSettingsAction } from './actions';
import { KEEP_LOGO, shrinkLogo } from './receipt-logo';

/** A made-up bill, to show how the shop's bills will look. */
function sampleSale(settings: ReceiptSettings, createdAt: string): SaleDetail {
  const line = (
    id: string,
    productName: string,
    productSinhalaName: string,
    retailPrice: string,
    unitPrice: string,
    quantity: string,
    gross: string,
  ): SaleDetail['lines'][number] => ({
    id,
    lineNo: Number(id),
    productId: id,
    productName,
    productSinhalaName,
    unit: 'pcs',
    quantity,
    unitPrice,
    retailPrice,
    gross,
    discount: '0.00',
    total: gross,
    costTotal: null,
    batches: [],
    returnedQuantity: '0.000',
  });
  return {
    id: 'sample',
    number: 123,
    shop: { id: settings.shopId, name: settings.shopName },
    cashier: { id: 'cashier', fullName: 'Cashier' },
    customer: null,
    priceTier: 'retail',
    paymentMethod: 'cash',
    itemCount: 2,
    subtotal: '520.00',
    discountTotal: '0.00',
    roundOff: '0.00',
    total: '520.00',
    paidCash: '520.00',
    paidCard: '0.00',
    creditAmount: '0.00',
    costTotal: null,
    profit: null,
    reprintCount: 0,
    voidedAt: null,
    refundedTotal: '0.00',
    createdAt,
    lines: [
      line(
        '1',
        'Bath soap 100g',
        'නාන සබන් 100g',
        '150.00',
        '145.00',
        '2.000',
        '290.00',
      ),
      line(
        '2',
        'Milk powder 400g',
        'කිරිපිටි 400g',
        '240.00',
        '230.00',
        '1.000',
        '230.00',
      ),
    ],
    cashTendered: '1000.00',
    changeDue: '480.00',
    cardReference: null,
    note: null,
    customerBalanceAfter: null,
    customerBalance: null,
    returns: [],
  };
}

/** Logo, name, address, phone, greeting and language of the shop's bills. */
export function ReceiptSettingsForm({
  settings,
  sampleTime,
}: {
  settings: ReceiptSettings;
  /** When the sample bill was made: from the server, so both draw the same. */
  sampleTime: string;
}) {
  const [state, formAction] = useActionState(
    saveReceiptSettingsAction,
    initialFormState,
  );
  const [name, setName] = useState(settings.name);
  const [address, setAddress] = useState(settings.address);
  const [phone, setPhone] = useState(settings.phone);
  const [greeting, setGreeting] = useState(settings.greeting);
  const [language, setLanguage] = useState<ReceiptLanguage>(settings.language);
  const [itemNames, setItemNames] = useState<ReceiptItemNames>(
    settings.itemNames,
  );
  const [logo, setLogo] = useState(settings.logo);
  /** Sent with the form: KEEP_LOGO, a new picture, or empty to take it off. */
  const [logoField, setLogoField] = useState(KEEP_LOGO);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const errors = state.fieldErrors ?? {};

  const pickLogo = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setPreparing(true);
    setLogoError(null);
    try {
      const picture = await shrinkLogo(file);
      setLogo(picture);
      setLogoField(picture);
    } catch (error) {
      setLogoError((error as Error).message);
    } finally {
      setPreparing(false);
    }
  };

  const removeLogo = () => {
    setLogo(null);
    setLogoField('');
    setLogoError(null);
  };

  const preview: ReceiptSettings = {
    ...settings,
    name,
    address,
    phone,
    greeting,
    language,
    itemNames,
    logo,
  };

  return (
    <div className="sale-layout">
      <div className="card">
        <div className="card__body">
          <form action={formAction} className="form" noValidate>
            <FormMessages state={state} />
            <input type="hidden" name="logo" value={logoField} />

            <div className="field">
              <span className="field__label">Logo (optional)</span>
              <div className="receipt-logo-field">
                <div className="receipt-logo-field__picture">
                  {logo ? (
                    // A data URL made in this browser: nothing to optimise.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logo} alt="The shop’s logo" />
                  ) : (
                    <span className="muted">No logo</span>
                  )}
                </div>
                <div className="stack" style={{ gap: 8 }}>
                  <div className="row" style={{ gap: 8 }}>
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={() => fileInput.current?.click()}
                      disabled={preparing}
                    >
                      <IconPhoto size={16} stroke={1.75} aria-hidden="true" />
                      {preparing
                        ? 'Preparing…'
                        : logo
                          ? 'Change logo'
                          : 'Choose a picture'}
                    </button>
                    {logo ? (
                      <button
                        type="button"
                        className="button button--secondary"
                        onClick={removeLogo}
                      >
                        <IconTrash size={16} stroke={1.75} aria-hidden="true" />
                        Remove
                      </button>
                    ) : null}
                  </div>
                  <input
                    ref={fileInput}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="visually-hidden"
                    tabIndex={-1}
                    aria-label="Logo picture"
                    onChange={(event) => void pickLogo(event)}
                  />
                  {logoError || errors['logo'] ? (
                    <span className="field__error" role="alert">
                      {logoError ?? errors['logo']}
                    </span>
                  ) : (
                    <span className="field__hint">
                      PNG, JPEG or WebP. It is made small and printed in black
                      and white, so a simple logo on a light background prints
                      best.
                    </span>
                  )}
                </div>
              </div>
            </div>

            <Field
              label="Shop name on bills"
              name="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={settings.shopName}
              maxLength={60}
              hint={`Leave empty to print “${settings.shopName}”.`}
              error={errors['name']}
            />

            <div className="field">
              <label htmlFor="field-address">Address</label>
              <textarea
                id="field-address"
                name="address"
                className="input"
                rows={RECEIPT_ADDRESS_MAX_LINES}
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                placeholder={'15/B1, Main Street,\nPugoda'}
                aria-invalid={errors['address'] ? true : undefined}
                aria-describedby="field-address-note"
              />
              <span
                id="field-address-note"
                className={errors['address'] ? 'field__error' : 'field__hint'}
              >
                {errors['address'] ??
                  `Up to ${RECEIPT_ADDRESS_MAX_LINES} lines.`}
              </span>
            </div>

            <Field
              label="Phone"
              name="phone"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="0740 220 141 / 0710 824 499"
              maxLength={60}
              inputMode="tel"
              error={errors['phone']}
            />

            <div className="field">
              <label htmlFor="field-greeting">Greeting</label>
              <textarea
                id="field-greeting"
                name="greeting"
                className="input"
                rows={RECEIPT_GREETING_MAX_LINES}
                value={greeting}
                onChange={(event) => setGreeting(event.target.value)}
                placeholder={DEFAULT_RECEIPT_GREETINGS[language]}
                aria-invalid={errors['greeting'] ? true : undefined}
                aria-describedby="field-greeting-note"
              />
              <span
                id="field-greeting-note"
                className={errors['greeting'] ? 'field__error' : 'field__hint'}
              >
                {errors['greeting'] ??
                  `Printed at the bottom. Leave empty for “${DEFAULT_RECEIPT_GREETINGS[language]}”`}
              </span>
            </div>

            <div className="field">
              <span className="field__label">Language of the bill</span>
              <div className="choice-row">
                {RECEIPT_LANGUAGES.map((option) => (
                  <label key={option} className="checkbox">
                    <input
                      type="radio"
                      name="language"
                      value={option}
                      checked={language === option}
                      onChange={() => setLanguage(option)}
                    />
                    <span>{RECEIPT_LANGUAGE_LABELS[option]}</span>
                  </label>
                ))}
              </div>
              {errors['language'] ? (
                <span className="field__error">{errors['language']}</span>
              ) : null}
            </div>

            <div className="field">
              <span className="field__label">Item names on the bill</span>
              <div className="choice-row">
                {RECEIPT_ITEM_NAMES.map((option) => (
                  <label key={option} className="checkbox">
                    <input
                      type="radio"
                      name="itemNames"
                      value={option}
                      checked={itemNames === option}
                      onChange={() => setItemNames(option)}
                    />
                    <span>{RECEIPT_ITEM_NAME_LABELS[option]}</span>
                  </label>
                ))}
              </div>
              {errors['itemNames'] ? (
                <span className="field__error">{errors['itemNames']}</span>
              ) : (
                <span className="field__hint">
                  {itemNames === 'sinhala'
                    ? 'Products with a Sinhala name print it. The others print their name. Set Sinhala names on each product, or in the Excel import.'
                    : 'Every item prints its product name.'}
                </span>
              )}
            </div>

            <div className="row">
              <SubmitButton pendingLabel="Saving…">Save</SubmitButton>
            </div>
          </form>
        </div>
      </div>

      <div className="card">
        <div className="card__header">
          <h2>Preview</h2>
          <span className="muted" style={{ fontSize: 13 }}>
            A sample bill
          </span>
        </div>
        <div className="receipt-paper">
          <Receipt sale={sampleSale(settings, sampleTime)} settings={preview} />
        </div>
      </div>
    </div>
  );
}
