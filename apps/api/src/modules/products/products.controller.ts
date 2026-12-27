import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  type CreateProductRequest,
  createProductRequestSchema,
  type ExportProductsQuery,
  exportProductsQuerySchema,
  type ImportProductsRequest,
  importProductsRequestSchema,
  type ListProductsQuery,
  listProductsQuerySchema,
  type UpdateProductRequest,
  updateProductRequestSchema,
} from '@kyndex-pos/shared-contracts';
import { type RequestMeta, ReqMeta } from '../../common/http/request-meta';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { ProductImportService } from './product-import.service';
import { ProductsService } from './products.service';

/** The product catalogue. Shop staff see their own shop; super admins every shop. */
@Controller('products')
export class ProductsController {
  constructor(
    private readonly products: ProductsService,
    private readonly importer: ProductImportService,
  ) {}

  @Get()
  @RequirePermissions('products:read')
  list(
    @CurrentPrincipal() principal: Principal,
    @Query(new ZodValidationPipe(listProductsQuerySchema))
    query: ListProductsQuery,
  ) {
    return this.products.list(principal, query);
  }

  /** Declared before `:id`, which would otherwise match "export". */
  @Get('export')
  @RequirePermissions('products:read')
  export(
    @CurrentPrincipal() principal: Principal,
    @Query(new ZodValidationPipe(exportProductsQuerySchema))
    query: ExportProductsQuery,
  ) {
    return this.products.export(principal, query);
  }

  /** Checks (`dryRun`) or saves spreadsheet rows. Nothing is saved if any row has a problem. */
  @Post('import')
  @RequirePermissions('products:manage')
  @HttpCode(HttpStatus.OK)
  import(
    @CurrentPrincipal() principal: Principal,
    @Body(new ZodValidationPipe(importProductsRequestSchema))
    body: ImportProductsRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.importer.import(principal, body, meta);
  }

  @Get(':id')
  @RequirePermissions('products:read')
  get(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.products.get(principal, id);
  }

  @Post()
  @RequirePermissions('products:manage')
  create(
    @CurrentPrincipal() principal: Principal,
    @Body(new ZodValidationPipe(createProductRequestSchema))
    body: CreateProductRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.products.create(principal, body, meta);
  }

  @Put(':id')
  @RequirePermissions('products:manage')
  update(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateProductRequestSchema))
    body: UpdateProductRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.products.update(principal, id, body, meta);
  }
}
