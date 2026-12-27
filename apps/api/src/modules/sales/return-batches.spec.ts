import { returnWindow, type SoldPart } from './return-batches';

// 2 kg from batch 3 at Rs 333.33 a kg (newest), then 1.5 kg from batch 1.
const parts: SoldPart[] = [
  { batchId: 'b3', productId: 'p', quantity: 2000, unitCost: '333.33' },
  { batchId: 'b1', productId: 'p', quantity: 1500, unitCost: '300.00' },
];

describe('returnWindow', () => {
  it('gives back to the newest batch first', () => {
    expect(returnWindow(parts, 0, 500)).toEqual({
      pieces: [
        { batchId: 'b3', productId: 'p', quantity: 500, unitCost: '333.33' },
      ],
      cost: 16667,
    });
  });

  it('spills into the next batch', () => {
    const { pieces, cost } = returnWindow(parts, 1500, 1000);
    expect(pieces.map((piece) => [piece.batchId, piece.quantity])).toEqual([
      ['b3', 500],
      ['b1', 500],
    ]);
    // Batch 3: 2 kg cost 666.66 less the 1.5 kg already back (500.00); then 0.5 kg at 300.
    expect(cost).toBe(66666 - 50000 + 15000);
  });

  it('adds up to the item’s cost on the bill however it comes back', () => {
    const onBill = 66666 + 45000;
    const pieces = [700, 700, 700, 1400];
    let from = 0;
    let total = 0;
    for (const quantity of pieces) {
      total += returnWindow(parts, from, quantity).cost;
      from += quantity;
    }
    expect(total).toBe(onBill);
  });
});
