import type { schema } from '@kyndex-pos/api-database';
import type {
  ProductUnit,
  StockAdjustmentReason,
  StockBatch,
  StockMovement,
  StockMovementType,
} from '@kyndex-pos/shared-contracts';

export type StockBatchRow = typeof schema.stockBatches.$inferSelect;

export function toStockBatch(
  row: StockBatchRow,
  showCost: boolean,
): StockBatch {
  return {
    id: row.id,
    productId: row.productId,
    number: row.number,
    code: row.code,
    supplierName: row.supplierName,
    receivedAt: row.receivedAt.toISOString(),
    expiryDate: row.expiryDate,
    manufacturedDate: row.manufacturedDate,
    buyingPrice: showCost ? row.buyingPrice : null,
    wholesalePrice: row.wholesalePrice,
    retailPrice: row.retailPrice,
    sellingPrice: row.sellingPrice,
    quantityReceived: row.quantityReceived,
    quantityOnHand: row.quantityOnHand,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export interface StockMovementRowView {
  id: string;
  shopId: string;
  shopName: string;
  productId: string;
  productName: string;
  productUnit: ProductUnit;
  batchId: string;
  batchNumber: number;
  batchCode: string | null;
  type: StockMovementType;
  reason: StockAdjustmentReason | null;
  saleId: string | null;
  saleNumber: number | null;
  quantity: string;
  balanceAfter: string;
  note: string | null;
  createdById: string | null;
  createdByName: string | null;
  createdAt: Date;
}

export function toStockMovement(row: StockMovementRowView): StockMovement {
  return {
    id: row.id,
    shop: { id: row.shopId, name: row.shopName },
    product: {
      id: row.productId,
      name: row.productName,
      unit: row.productUnit,
    },
    batch: { id: row.batchId, number: row.batchNumber, code: row.batchCode },
    type: row.type,
    reason: row.reason,
    sale:
      row.saleId && row.saleNumber !== null
        ? { id: row.saleId, number: row.saleNumber }
        : null,
    quantity: row.quantity,
    balanceAfter: row.balanceAfter,
    note: row.note,
    createdBy:
      row.createdById && row.createdByName
        ? { id: row.createdById, fullName: row.createdByName }
        : null,
    createdAt: row.createdAt.toISOString(),
  };
}
