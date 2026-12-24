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
  type CreateSaleRequest,
  type CreateSaleReturnRequest,
  createSaleRequestSchema,
  createSaleReturnRequestSchema,
  type ListSalesQuery,
  listSalesQuerySchema,
  type SaleCatalogQuery,
  saleCatalogQuerySchema,
  type SalesSummaryQuery,
  salesSummaryQuerySchema,
} from '@kyndex-pos/shared-contracts';
import { type RequestMeta, ReqMeta } from '../../common/http/request-meta';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { SaleReturnsService } from './sale-returns.service';
import { SalesService } from './sales.service';

/**
 * Bills. Anyone who may see sales sees their own bills; with `sales:read-all`,
 * every bill of the shop.
 */
@Controller('sales')
export class SalesController {
  constructor(
    private readonly sales: SalesService,
    private readonly returns: SaleReturnsService,
  ) {}

  /** Products for the till, by name or barcode, with their stock on hand. */
  @Get('catalog')
  @RequirePermissions('sales:create')
  catalog(
    @CurrentPrincipal() principal: Principal,
    @Query(new ZodValidationPipe(saleCatalogQuerySchema))
    query: SaleCatalogQuery,
  ) {
    return this.sales.catalog(principal, query);
  }

  @Get('summary')
  @RequirePermissions('sales:read-own')
  summary(
    @CurrentPrincipal() principal: Principal,
    @Query(new ZodValidationPipe(salesSummaryQuerySchema))
    query: SalesSummaryQuery,
  ) {
    return this.sales.summary(principal, query);
  }

  @Post()
  @RequirePermissions('sales:create')
  create(
    @CurrentPrincipal() principal: Principal,
    @Body(new ZodValidationPipe(createSaleRequestSchema))
    body: CreateSaleRequest,
  ) {
    return this.sales.create(principal, body);
  }

  @Get()
  @RequirePermissions('sales:read-own')
  list(
    @CurrentPrincipal() principal: Principal,
    @Query(new ZodValidationPipe(listSalesQuerySchema))
    query: ListSalesQuery,
  ) {
    return this.sales.list(principal, query);
  }

  @Get(':id')
  @RequirePermissions('sales:read-own')
  detail(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.sales.detail(principal, id);
  }

  /** Records a reprint. The copy prints marked DUPLICATE. */
  @Post(':id/reprints')
  @RequirePermissions('sales:read-own')
  reprint(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.sales.reprint(principal, id, meta);
  }

  /**
   * Voids the bill or refunds items of it, on a bill the caller may see. With
   * `sales:void` on their own; cashiers who bill need an admin's PIN.
   */
  @Post(':id/returns')
  @RequirePermissions('sales:read-own')
  createReturn(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(createSaleReturnRequestSchema))
    body: CreateSaleReturnRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.returns.create(principal, id, body, meta);
  }
}
