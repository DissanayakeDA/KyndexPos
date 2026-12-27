import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import {
  type ReceiptSettingsQuery,
  receiptSettingsQuerySchema,
  type UpdateReceiptSettingsRequest,
  updateReceiptSettingsRequestSchema,
} from '@kyndex-pos/shared-contracts';
import { type RequestMeta, ReqMeta } from '../../common/http/request-meta';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { ReceiptSettingsService } from './receipt-settings.service';

/** What a shop prints on its bills. */
@Controller('receipt-settings')
export class ReceiptSettingsController {
  constructor(private readonly settings: ReceiptSettingsService) {}

  /** For printing bills and slips: anyone who can see bills. */
  @Get()
  @RequirePermissions('sales:read-own')
  get(
    @CurrentPrincipal() principal: Principal,
    @Query(new ZodValidationPipe(receiptSettingsQuerySchema))
    query: ReceiptSettingsQuery,
  ) {
    return this.settings.get(principal, query.shopId);
  }

  @Put()
  @RequirePermissions('shop-settings:manage')
  update(
    @CurrentPrincipal() principal: Principal,
    @Body(new ZodValidationPipe(updateReceiptSettingsRequestSchema))
    body: UpdateReceiptSettingsRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.settings.update(principal, body, meta);
  }
}
