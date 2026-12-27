import { fromThousandths, multiplyCents } from '@kyndex-pos/shared-contracts';

/** Stock of a bill item, as taken from one batch. */
export interface SoldPart {
  batchId: string;
  productId: string;
  /** Thousandths sold from the batch, above zero. */
  quantity: number;
  /** The batch's buying price. */
  unitCost: string;
}

export interface ReturnedPiece {
  batchId: string;
  productId: string;
  /** Thousandths given back to the batch. */
  quantity: number;
  unitCost: string;
}

/** The cost, in cents, of the first `upTo` thousandths of the parts in order. */
function costUpTo(parts: readonly SoldPart[], upTo: number): number {
  let start = 0;
  let cost = 0;
  for (const part of parts) {
    const covered = Math.min(Math.max(upTo - start, 0), part.quantity);
    if (covered > 0)
      cost += multiplyCents(fromThousandths(covered), part.unitCost);
    start += part.quantity;
  }
  return cost;
}

/**
 * Which batches a returned quantity of a bill item goes back to, and what it
 * cost. Returns go back to the newest batch first, so `parts` must be in that
 * order; `from` is how much of the item came back already, damaged or not.
 * Costs are cut from the start of the parts, so all the item's returns add up
 * to its cost on the bill exactly.
 */
export function returnWindow(
  parts: readonly SoldPart[],
  from: number,
  quantity: number,
): { pieces: ReturnedPiece[]; cost: number } {
  const end = from + quantity;
  const pieces: ReturnedPiece[] = [];
  let start = 0;
  for (const part of parts) {
    const overlap =
      Math.min(end, start + part.quantity) - Math.max(from, start);
    if (overlap > 0)
      pieces.push({
        batchId: part.batchId,
        productId: part.productId,
        quantity: overlap,
        unitCost: part.unitCost,
      });
    start += part.quantity;
  }
  return { pieces, cost: costUpTo(parts, end) - costUpTo(parts, from) };
}
