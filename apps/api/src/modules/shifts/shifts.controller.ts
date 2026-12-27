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
  type EndShiftRequest,
  endShiftRequestSchema,
  type ListShiftsQuery,
  listShiftsQuerySchema,
  type StartShiftRequest,
  startShiftRequestSchema,
} from '@kyndex-pos/shared-contracts';
import { type RequestMeta, ReqMeta } from '../../common/http/request-meta';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { ShiftsService } from './shifts.service';

/** Shifts at the till: for everyone who bills. */
@Controller('shifts')
export class ShiftsController {
  constructor(private readonly shifts: ShiftsService) {}

  /** Whose shift is open on the drawer, or how the next one can start. */
  @Get('current')
  @RequirePermissions('sales:create')
  current(@CurrentPrincipal() principal: Principal) {
    return this.shifts.status(principal);
  }

  @Get()
  @RequirePermissions('sales:create')
  list(
    @CurrentPrincipal() principal: Principal,
    @Query(new ZodValidationPipe(listShiftsQuerySchema))
    query: ListShiftsQuery,
  ) {
    return this.shifts.list(principal, query);
  }

  /** Starts the caller's shift. */
  @Post()
  @RequirePermissions('sales:create')
  start(
    @CurrentPrincipal() principal: Principal,
    @Body(new ZodValidationPipe(startShiftRequestSchema))
    body: StartShiftRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.shifts.start(principal, body, meta);
  }

  @Get(':id')
  @RequirePermissions('sales:create')
  get(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.shifts.get(principal, id);
  }

  /** An ended shift's report, to print. */
  @Get(':id/report')
  @RequirePermissions('sales:create')
  report(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.shifts.report(principal, id);
  }

  @Post(':id/end')
  @RequirePermissions('sales:create')
  end(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(endShiftRequestSchema)) body: EndShiftRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.shifts.end(principal, id, body, meta);
  }
}
