import { Module } from '@nestjs/common';
import { ReceiptSettingsController } from './receipt-settings.controller';
import { ReceiptSettingsService } from './receipt-settings.service';

@Module({
  controllers: [ReceiptSettingsController],
  providers: [ReceiptSettingsService],
})
export class ReceiptSettingsModule {}
