import { Module } from '@nestjs/common';
import { ApprovalsModule } from '../approvals/approvals.module';
import { CashController } from './cash.controller';
import { CashService } from './cash.service';

@Module({
  imports: [ApprovalsModule],
  controllers: [CashController],
  providers: [CashService],
})
export class CashModule {}
