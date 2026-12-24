import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  type AdjustStockRequest,
  adjustStockRequestSchema,
  type ListStockBatchesQuery,
  listStockBatchesQuerySchema,
  type ListStockMovementsQuery,
  listStockMovementsQuerySchema,
  type ReceiveStockRequest,
  receiveStockRequestSchema,
  type UpdateStockBatchRequest,
  updateStockBatchRequestSchema,
} from '@kyndex-pos/shared-contracts';
import { type RequestMeta, ReqMeta } from '../../common/http/request-meta';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { StockService } from './stock.service';

/** Stock batches, deliveries, adjustments and stock history. */
@Controller()
export class StockController {
  constructor(private readonly stock: StockService) {}

  @Get('products/:productId/batches')
  @RequirePermissions('inventory:read')
  listBatches(
    @CurrentPrincipal() principal: Principal,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Query(new ZodValidationPipe(listStockBatchesQuerySchema))
    query: ListStockBatchesQuery,
  ) {
    return this.stock.listBatches(principal, productId, query);
  }

  /** Receives a delivery as a new batch. */
  @Post('products/:productId/batches')
  @RequirePermissions('inventory:receive')
  receive(
    @CurrentPrincipal() principal: Principal,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body(new ZodValidationPipe(receiveStockRequestSchema))
    body: ReceiveStockRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.stock.receive(principal, productId, body, meta);
  }

  @Patch('stock-batches/:id')
  @RequirePermissions('inventory:adjust')
  updateBatch(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateStockBatchRequestSchema))
    body: UpdateStockBatchRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.stock.updateBatch(principal, id, body, meta);
  }

  @Post('stock-adjustments')
  @RequirePermissions('inventory:adjust')
  adjust(
    @CurrentPrincipal() principal: Principal,
    @Body(new ZodValidationPipe(adjustStockRequestSchema))
    body: AdjustStockRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.stock.adjust(principal, body, meta);
  }

  @Get('stock-movements')
  @RequirePermissions('inventory:read')
  listMovements(
    @CurrentPrincipal() principal: Principal,
    @Query(new ZodValidationPipe(listStockMovementsQuerySchema))
    query: ListStockMovementsQuery,
  ) {
    return this.stock.listMovements(principal, query);
  }
}
