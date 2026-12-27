import {
  CASH_COINS,
  CASH_NOTES,
  type CashDenomination,
  countedCents,
  type DenominationKey,
  fromCents,
} from '@kyndex-pos/shared-contracts';
import { type CountTexts, readCounts, typedCount } from '../lib/shifts';
import { formatMoney } from './ui';

const note = (value: CashDenomination) => formatMoney(fromCents(value * 100));

/**
 * Counting the drawer: how many of each note and coin, and what they add up
 * to. The form keeps what is typed.
 */
export function DenominationCounter({
  title,
  texts,
  fieldErrors,
  onChange,
}: {
  title: string;
  texts: CountTexts;
  fieldErrors: Record<string, string>;
  onChange: (key: DenominationKey, text: string) => void;
}) {
  const { counts, problems } = readCounts(texts);
  const counted = fromCents(countedCents(counts));
  const problem =
    Object.keys(problems).length > 0
      ? 'Enter how many as whole numbers.'
      : (Object.entries(fieldErrors).find(([key]) =>
          key.startsWith('counts'),
        )?.[1] ?? null);

  const rows = (values: readonly CashDenomination[], heading: string) => (
    <>
      <tr className="drawer-counter__heading">
        <th colSpan={3}>{heading}</th>
      </tr>
      {values.map((value) => {
        const key = `${value}` as const;
        const many = typedCount(texts[key] ?? '');
        const id = `count-${value}`;
        return (
          <tr key={value}>
            <th scope="row">
              <label htmlFor={id}>{note(value)}</label>
            </th>
            <td>
              <input
                id={id}
                className="input drawer-counter__input"
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                placeholder="0"
                value={texts[key] ?? ''}
                aria-invalid={
                  fieldErrors[`counts.${value}`] || many === null
                    ? true
                    : undefined
                }
                aria-label={`How many of ${note(value)}`}
                onChange={(event) => onChange(key, event.target.value)}
              />
            </td>
            <td className="num">
              {many ? formatMoney(fromCents(value * 100 * many)) : '—'}
            </td>
          </tr>
        );
      })}
    </>
  );

  return (
    <div className="card">
      <div className="card__header">
        <h2>{title}</h2>
        <span className="muted">How many of each note and coin</span>
      </div>
      <table className="table drawer-counter">
        <colgroup>
          <col className="drawer-counter__col-value" />
          <col className="drawer-counter__col-many" />
          <col />
        </colgroup>
        <tbody>
          {rows(CASH_NOTES, 'Notes')}
          {rows(CASH_COINS, 'Coins')}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={2}>
              Counted
            </th>
            <td className="num">{formatMoney(counted)}</td>
          </tr>
        </tfoot>
      </table>
      {problem ? (
        <p className="field__error drawer-counter__error">{problem}</p>
      ) : null}
    </div>
  );
}
