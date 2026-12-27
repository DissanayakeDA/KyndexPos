import type { z } from 'zod';
import {
  endShiftRequestSchema,
  listShiftsQuerySchema,
  startShiftRequestSchema,
} from './shifts';

const REF = '9b2d5c3e-1a4f-4e6b-8c7d-2e3f4a5b6c7d';
const LAST_SHIFT = '3f1e2d4c-5b6a-4789-9abc-def012345678';

/** Field path → first message, like the forms show them. */
function errors(schema: z.ZodType, input: unknown): Record<string, string> {
  const result = schema.safeParse(input);
  if (result.success) return {};
  const found: Record<string, string> = {};
  for (const issue of result.error.issues)
    found[issue.path.join('.')] ??= issue.message;
  return found;
}

describe('startShiftRequestSchema', () => {
  it('starts with the drawer counted', () => {
    expect(
      startShiftRequestSchema.parse({
        clientRef: REF,
        counts: { '1000': 4, '100': 10 },
      }),
    ).toEqual({ clientRef: REF, counts: { '1000': 4, '100': 10 } });
  });

  it('starts with an empty drawer', () => {
    expect(
      errors(startShiftRequestSchema, { clientRef: REF, counts: {} }),
    ).toEqual({});
  });

  it('starts with the last shift’s count, without counting again', () => {
    expect(
      startShiftRequestSchema.parse({
        clientRef: REF,
        takeOverFrom: LAST_SHIFT,
      }),
    ).toEqual({ clientRef: REF, takeOverFrom: LAST_SHIFT });
  });

  it('needs a count or the last shift, not both and not neither', () => {
    const message = 'Count the drawer, or start with the last count';
    expect(errors(startShiftRequestSchema, { clientRef: REF })).toEqual({
      counts: message,
    });
    expect(
      errors(startShiftRequestSchema, {
        clientRef: REF,
        counts: { '100': 1 },
        takeOverFrom: LAST_SHIFT,
      }),
    ).toEqual({ counts: message });
  });

  it('refuses notes the shop does not have, and counts that are not whole', () => {
    expect(
      Object.keys(
        errors(startShiftRequestSchema, {
          clientRef: REF,
          counts: { '200': 1 },
        }),
      ),
    ).toEqual(['counts']);
    expect(
      errors(startShiftRequestSchema, {
        clientRef: REF,
        counts: { '100': 1.5 },
      }),
    ).toEqual({ 'counts.100': 'Enter a whole number' });
    expect(
      errors(startShiftRequestSchema, {
        clientRef: REF,
        counts: { '100': -1 },
      }),
    ).toEqual({ 'counts.100': 'Enter how many, or leave it empty' });
  });

  it('needs the screen’s reference, and a shift to take over by its id', () => {
    expect(errors(startShiftRequestSchema, { counts: {} })).toHaveProperty(
      'clientRef',
    );
    expect(
      errors(startShiftRequestSchema, {
        clientRef: REF,
        takeOverFrom: 'the last one',
      }),
    ).toHaveProperty('takeOverFrom');
  });
});

describe('endShiftRequestSchema', () => {
  it('ends with the drawer counted, and a note, trimmed', () => {
    expect(
      endShiftRequestSchema.parse({
        clientRef: REF,
        counts: { '5000': 2, '10': 5 },
        note: '  Rs 50 over: change  ',
      }),
    ).toEqual({
      clientRef: REF,
      counts: { '5000': 2, '10': 5 },
      note: 'Rs 50 over: change',
    });
  });

  it('needs the count, which can be an empty drawer', () => {
    expect(errors(endShiftRequestSchema, { clientRef: REF })).toHaveProperty(
      'counts',
    );
    expect(
      errors(endShiftRequestSchema, { clientRef: REF, counts: {} }),
    ).toEqual({});
  });

  it('keeps notes short', () => {
    expect(
      errors(endShiftRequestSchema, {
        clientRef: REF,
        counts: {},
        note: 'x'.repeat(301),
      }),
    ).toEqual({ note: 'Note must be at most 300 characters' });
  });
});

describe('listShiftsQuerySchema', () => {
  it('pages, and takes a shop and a cashier by id', () => {
    expect(listShiftsQuerySchema.parse({ page: '2' })).toMatchObject({
      page: 2,
    });
    expect(
      listShiftsQuerySchema.safeParse({ shopId: 'not-a-shop' }).success,
    ).toBe(false);
    expect(
      listShiftsQuerySchema.safeParse({ userId: 'not-a-user' }).success,
    ).toBe(false);
    expect(
      listShiftsQuerySchema.safeParse({ userId: LAST_SHIFT }).success,
    ).toBe(true);
  });
});
