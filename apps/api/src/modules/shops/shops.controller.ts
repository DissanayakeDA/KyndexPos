import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  type CreateShopRequest,
  createShopRequestSchema,
  type ListShopsQuery,
  listShopsQuerySchema,
  type UpdateShopRequest,
  updateShopRequestSchema,
} from '@kyndex-pos/shared-contracts';
import { type RequestMeta, ReqMeta } from '../../common/http/request-meta';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { ShopsService } from './shops.service';

/** Tenant management. Platform permissions only (super admin). */
@Controller('shops')
export class ShopsController {
  constructor(private readonly shops: ShopsService) {}

  @Get()
  @RequirePermissions('shops:read')
  list(
    @Query(new ZodValidationPipe(listShopsQuerySchema)) query: ListShopsQuery,
  ) {
    return this.shops.list(query);
  }

  @Get(':id')
  @RequirePermissions('shops:read')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.shops.get(id);
  }

  @Post()
  @RequirePermissions('shops:manage')
  create(
    @CurrentPrincipal() principal: Principal,
    @Body(new ZodValidationPipe(createShopRequestSchema))
    body: CreateShopRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.shops.create(principal, body, meta);
  }

  @Patch(':id')
  @RequirePermissions('shops:manage')
  update(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateShopRequestSchema))
    body: UpdateShopRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.shops.update(principal, id, body, meta);
  }
}
