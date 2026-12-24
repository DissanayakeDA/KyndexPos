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
  type CreateCustomerRequest,
  createCustomerRequestSchema,
  type ListCustomerEntriesQuery,
  listCustomerEntriesQuerySchema,
  type ListCustomersQuery,
  listCustomersQuerySchema,
  type RecordCustomerPaymentRequest,
  recordCustomerPaymentRequestSchema,
  type UpdateCustomerRequest,
  updateCustomerRequestSchema,
} from '@kyndex-pos/shared-contracts';
import { type RequestMeta, ReqMeta } from '../../common/http/request-meta';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { CustomersService } from './customers.service';

@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @RequirePermissions('customers:read')
  list(
    @CurrentPrincipal() principal: Principal,
    @Query(new ZodValidationPipe(listCustomersQuerySchema))
    query: ListCustomersQuery,
  ) {
    return this.customers.list(principal, query);
  }

  @Post()
  @RequirePermissions('customers:manage')
  create(
    @CurrentPrincipal() principal: Principal,
    @Body(new ZodValidationPipe(createCustomerRequestSchema))
    body: CreateCustomerRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.customers.create(principal, body, meta);
  }

  @Get(':id')
  @RequirePermissions('customers:read')
  get(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.customers.get(principal, id);
  }

  @Patch(':id')
  @RequirePermissions('customers:manage')
  update(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateCustomerRequestSchema))
    body: UpdateCustomerRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.customers.update(principal, id, body, meta);
  }

  /** Bills on credit and payments, newest first. */
  @Get(':id/entries')
  @RequirePermissions('customers:read')
  listEntries(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodValidationPipe(listCustomerEntriesQuerySchema))
    query: ListCustomerEntriesQuery,
  ) {
    return this.customers.listEntries(principal, id, query);
  }

  /** Takes a payment of what the customer owes. */
  @Post(':id/payments')
  @RequirePermissions('customers:manage')
  recordPayment(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(recordCustomerPaymentRequestSchema))
    body: RecordCustomerPaymentRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.customers.recordPayment(principal, id, body, meta);
  }
}
