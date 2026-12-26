import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  type CreateGoodsReceiptRequest,
  createGoodsReceiptRequestSchema,
  type ListGoodsReceiptsQuery,
  listGoodsReceiptsQuerySchema,
} from '@kyndex-pos/shared-contracts';
import { type RequestMeta, ReqMeta } from '../../common/http/request-meta';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { GoodsReceiptsService } from './goods-receipts.service';

/** Goods received notes: deliveries from suppliers. */
@Controller('goods-receipts')
export class GoodsReceiptsController {
  constructor(private readonly receipts: GoodsReceiptsService) {}

  @Get()
  @RequirePermissions('suppliers:read')
  list(
    @CurrentPrincipal() principal: Principal,
    @Query(new ZodValidationPipe(listGoodsReceiptsQuerySchema))
    query: ListGoodsReceiptsQuery,
  ) {
    return this.receipts.list(principal, query);
  }

  /** Receives every item of a delivery and adds it to the supplier's account. */
  @Post()
  @RequirePermissions('inventory:receive', 'suppliers:read')
  create(
    @CurrentPrincipal() principal: Principal,
    @Body(new ZodValidationPipe(createGoodsReceiptRequestSchema))
    body: CreateGoodsReceiptRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.receipts.create(principal, body, meta);
  }

  @Get(':id')
  @RequirePermissions('suppliers:read')
  get(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.receipts.get(principal, id);
  }
}
