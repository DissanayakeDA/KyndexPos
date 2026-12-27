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
  type CreateSupplierRequest,
  createSupplierRequestSchema,
  type ListSupplierEntriesQuery,
  listSupplierEntriesQuerySchema,
  type ListSuppliersQuery,
  listSuppliersQuerySchema,
  type RecordSupplierPaymentRequest,
  recordSupplierPaymentRequestSchema,
  type UpdateSupplierRequest,
  updateSupplierRequestSchema,
} from '@kyndex-pos/shared-contracts';
import { type RequestMeta, ReqMeta } from '../../common/http/request-meta';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { SuppliersService } from './suppliers.service';

@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  @Get()
  @RequirePermissions('suppliers:read')
  list(
    @CurrentPrincipal() principal: Principal,
    @Query(new ZodValidationPipe(listSuppliersQuerySchema))
    query: ListSuppliersQuery,
  ) {
    return this.suppliers.list(principal, query);
  }

  @Post()
  @RequirePermissions('suppliers:manage')
  create(
    @CurrentPrincipal() principal: Principal,
    @Body(new ZodValidationPipe(createSupplierRequestSchema))
    body: CreateSupplierRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.suppliers.create(principal, body, meta);
  }

  @Get(':id')
  @RequirePermissions('suppliers:read')
  get(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.suppliers.get(principal, id);
  }

  @Patch(':id')
  @RequirePermissions('suppliers:manage')
  update(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateSupplierRequestSchema))
    body: UpdateSupplierRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.suppliers.update(principal, id, body, meta);
  }

  /** Pays the supplier on account: takes it off what the shop owes them. */
  @Post(':id/payments')
  @RequirePermissions('suppliers:read', 'suppliers:pay')
  recordPayment(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(recordSupplierPaymentRequestSchema))
    body: RecordSupplierPaymentRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.suppliers.recordPayment(principal, id, body, meta);
  }

  /** Every change to what the shop owes the supplier, newest first. */
  @Get(':id/entries')
  @RequirePermissions('suppliers:read')
  listEntries(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodValidationPipe(listSupplierEntriesQuerySchema))
    query: ListSupplierEntriesQuery,
  ) {
    return this.suppliers.listEntries(principal, id, query);
  }
}
