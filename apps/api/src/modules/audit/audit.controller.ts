import { Controller, Get, Query } from '@nestjs/common';
import {
  type ListAuditLogsQuery,
  listAuditLogsQuerySchema,
} from '@kyndex-pos/shared-contracts';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { AuditService } from './audit.service';

@Controller('audit-logs')
@RequirePermissions('audit-logs:read')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  list(
    @CurrentPrincipal() principal: Principal,
    @Query(new ZodValidationPipe(listAuditLogsQuerySchema))
    query: ListAuditLogsQuery,
  ) {
    return this.audit.list(principal, query);
  }
}
