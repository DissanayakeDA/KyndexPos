import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { ShopsController } from './shops.controller';
import { ShopsService } from './shops.service';

@Module({
  imports: [UsersModule],
  controllers: [ShopsController],
  providers: [ShopsService],
})
export class ShopsModule {}
