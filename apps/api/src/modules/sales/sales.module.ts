import { Module } from '@nestjs/common';
import { SaleReturnsService } from './sale-returns.service';
import { SalesController } from './sales.controller';
import { SalesService } from './sales.service';

@Module({
  controllers: [SalesController],
  providers: [SalesService, SaleReturnsService],
})
export class SalesModule {}
