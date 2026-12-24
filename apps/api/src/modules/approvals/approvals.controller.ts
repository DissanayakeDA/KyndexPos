import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Put,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  type SetApprovalPinRequest,
  setApprovalPinRequestSchema,
} from '@kyndex-pos/shared-contracts';
import { type RequestMeta, ReqMeta } from '../../common/http/request-meta';
import { AUTH_IP_LIMIT } from '../../common/throttling/throttling';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { ApprovalsService } from './approvals.service';

/** Admin approval PINs, and the admins who can approve at the till. */
@Controller('approvals')
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalsService) {}

  /** Admins of the caller's shop who can approve a void or refund now. */
  @Get('approvers')
  @RequirePermissions('sales:read-own')
  approvers(@CurrentPrincipal() principal: Principal) {
    return this.approvals.approvers(principal);
  }

  /** The caller's own approval PIN: set or not, locked or not. */
  @Get('pin')
  pin(@CurrentPrincipal() principal: Principal) {
    return this.approvals.status(principal);
  }

  /** Sets or changes the caller's PIN. Needs their sign-in password. */
  @Put('pin')
  @Throttle(AUTH_IP_LIMIT)
  setPin(
    @CurrentPrincipal() principal: Principal,
    @Body(new ZodValidationPipe(setApprovalPinRequestSchema))
    body: SetApprovalPinRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.approvals.setPin(principal, body, meta);
  }

  @Delete('pin')
  @HttpCode(HttpStatus.OK)
  removePin(
    @CurrentPrincipal() principal: Principal,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.approvals.removePin(principal, meta);
  }
}
