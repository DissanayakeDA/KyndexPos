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
  type ListCashMovementsQuery,
  listCashMovementsQuerySchema,
  type RecordCashMovementRequest,
  recordCashMovementRequestSchema,
} from '@kyndex-pos/shared-contracts';
import { type RequestMeta, ReqMeta } from '../../common/http/request-meta';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { CurrentPrincipal } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { CashService } from './cash.service';

/**
 * Cash in and out of the drawer. Open to people at the till (`sales:create`)
 * and those with `cash:manage`; the service checks which, because either one
 * will do. Cashiers without `cash:manage` see their own movements and need an
 * admin's PIN for each one.
 */
@Controller('cash-movements')
export class CashController {
  constructor(private readonly cash: CashService) {}

  @Get()
  list(
    @CurrentPrincipal() principal: Principal,
    @Query(new ZodValidationPipe(listCashMovementsQuerySchema))
    query: ListCashMovementsQuery,
  ) {
    return this.cash.list(principal, query);
  }

  @Post()
  record(
    @CurrentPrincipal() principal: Principal,
    @Body(new ZodValidationPipe(recordCashMovementRequestSchema))
    body: RecordCashMovementRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.cash.record(principal, body, meta);
  }

  @Get(':id')
  get(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cash.get(principal, id);
  }
}
