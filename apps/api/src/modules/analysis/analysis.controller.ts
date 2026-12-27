import { Controller, Get, Query } from '@nestjs/common';
import {
  type AnalysisQuery,
  analysisQuerySchema,
  type BestSellersQuery,
  bestSellersQuerySchema,
  type StockAlertsQuery,
  stockAlertsQuerySchema,
} from '@kyndex-pos/shared-contracts';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { AnalysisService } from './analysis.service';

/** How the shop is doing, for people who read reports. */
@Controller('analysis')
export class AnalysisController {
  constructor(private readonly analysis: AnalysisService) {}

  /** Takings and profit, the sales trend and busy hours over a period. */
  @Get('sales')
  @RequirePermissions('reports:read')
  sales(
    @CurrentPrincipal() principal: Principal,
    @Query(new ZodValidationPipe(analysisQuerySchema)) query: AnalysisQuery,
  ) {
    return this.analysis.sales(principal, query);
  }

  /** The products that sold best over a period. */
  @Get('best-sellers')
  @RequirePermissions('reports:read')
  bestSellers(
    @CurrentPrincipal() principal: Principal,
    @Query(new ZodValidationPipe(bestSellersQuerySchema))
    query: BestSellersQuery,
  ) {
    return this.analysis.bestSellers(principal, query);
  }

  /** Stock out, low, expired or expiring soon, as of now. */
  @Get('stock-alerts')
  @RequirePermissions('reports:read')
  stockAlerts(
    @CurrentPrincipal() principal: Principal,
    @Query(new ZodValidationPipe(stockAlertsQuerySchema))
    query: StockAlertsQuery,
  ) {
    return this.analysis.stockAlerts(principal, query);
  }
}
