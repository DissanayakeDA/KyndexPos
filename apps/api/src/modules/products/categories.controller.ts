import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  type CreateCategoryRequest,
  createCategoryRequestSchema,
  type ListCategoriesQuery,
  listCategoriesQuerySchema,
  type UpdateCategoryRequest,
  updateCategoryRequestSchema,
} from '@kyndex-pos/shared-contracts';
import { type RequestMeta, ReqMeta } from '../../common/http/request-meta';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { CategoriesService } from './categories.service';

/** Product categories, per shop. */
@Controller('product-categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @RequirePermissions('products:read')
  list(
    @CurrentPrincipal() principal: Principal,
    @Query(new ZodValidationPipe(listCategoriesQuerySchema))
    query: ListCategoriesQuery,
  ) {
    return this.categories.list(principal, query);
  }

  @Post()
  @RequirePermissions('products:manage')
  create(
    @CurrentPrincipal() principal: Principal,
    @Body(new ZodValidationPipe(createCategoryRequestSchema))
    body: CreateCategoryRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.categories.create(principal, body, meta);
  }

  @Patch(':id')
  @RequirePermissions('products:manage')
  rename(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateCategoryRequestSchema))
    body: UpdateCategoryRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.categories.rename(principal, id, body, meta);
  }

  @Delete(':id')
  @RequirePermissions('products:manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.categories.remove(principal, id, meta);
  }
}
