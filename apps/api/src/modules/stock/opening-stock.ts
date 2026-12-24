import { randomUUID } from 'node:crypto';
import { type DatabaseExecutor, schema } from '@kyndex-pos/api-database';

const { stockBatches, stockMovements } = schema;

/** Stock a new product starts with: its first batch, at the product's prices. */
export interface OpeningStock {
  shopId: string;
  productId: string;
  quantity: string;
  supplierName: string | null;
  buyingPrice: string;
  wholesalePrice: string;
  retailPrice: string;
  sellingPrice: string;
  createdBy: string;
  note: string;
}

const CHUNK = 500;

/**
 * Records starting stock as batch 1 of each product, with an `opening` stock
 * movement. Products starting with no stock get no batch. Call inside the
 * transaction that inserts the products, after `products.stock_quantity` is set.
 */
export async function insertOpeningStock(
  tx: DatabaseExecutor,
  items: readonly OpeningStock[],
): Promise<void> {
  const stocked = items
    .filter((item) => Number(item.quantity) > 0)
    .map((item) => ({ ...item, batchId: randomUUID() }));

  for (let start = 0; start < stocked.length; start += CHUNK) {
    const chunk = stocked.slice(start, start + CHUNK);
    await tx.insert(stockBatches).values(
      chunk.map((item) => ({
        id: item.batchId,
        shopId: item.shopId,
        productId: item.productId,
        number: 1,
        supplierName: item.supplierName,
        buyingPrice: item.buyingPrice,
        wholesalePrice: item.wholesalePrice,
        retailPrice: item.retailPrice,
        sellingPrice: item.sellingPrice,
        quantityReceived: item.quantity,
        quantityOnHand: item.quantity,
        createdBy: item.createdBy,
      })),
    );
    await tx.insert(stockMovements).values(
      chunk.map((item) => ({
        shopId: item.shopId,
        productId: item.productId,
        batchId: item.batchId,
        type: 'opening' as const,
        quantity: item.quantity,
        balanceAfter: item.quantity,
        unitCost: item.buyingPrice,
        note: item.note,
        createdBy: item.createdBy,
      })),
    );
  }
}
