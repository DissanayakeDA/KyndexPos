import { Module } from '@nestjs/common';
import { ApprovalsModule } from '../approvals/approvals.module';
import { SaleReturnsService } from './sale-returns.service';
import { SalesController } from './sales.controller';
import { SalesService } from './sales.service';

@Module({
  imports: [ApprovalsModule],
  controllers: [SalesController],
  providers: [SalesService, SaleReturnsService],
})
export class SalesModule {}
