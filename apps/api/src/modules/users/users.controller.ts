import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  type CreateUserRequest,
  createUserRequestSchema,
  type ListUsersQuery,
  listUsersQuerySchema,
  type ResetUserPasswordRequest,
  resetUserPasswordRequestSchema,
  type SetUserPermissionsRequest,
  setUserPermissionsRequestSchema,
  type UpdateUserRequest,
  updateUserRequestSchema,
} from '@kyndex-pos/shared-contracts';
import { type RequestMeta, ReqMeta } from '../../common/http/request-meta';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { UsersService } from './users.service';

/** Staff management. Admins see their own shop. Super admins see every shop. */
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @RequirePermissions('users:read')
  list(
    @CurrentPrincipal() principal: Principal,
    @Query(new ZodValidationPipe(listUsersQuerySchema)) query: ListUsersQuery,
  ) {
    return this.users.list(principal, query);
  }

  @Get(':id')
  @RequirePermissions('users:read')
  get(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.users.get(principal, id);
  }

  @Post()
  @RequirePermissions('users:manage')
  create(
    @CurrentPrincipal() principal: Principal,
    @Body(new ZodValidationPipe(createUserRequestSchema))
    body: CreateUserRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.users.create(principal, body, meta);
  }

  @Patch(':id')
  @RequirePermissions('users:manage')
  update(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateUserRequestSchema))
    body: UpdateUserRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.users.update(principal, id, body, meta);
  }

  @Put(':id/permissions')
  @RequirePermissions('users:manage')
  setPermissions(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(setUserPermissionsRequestSchema))
    body: SetUserPermissionsRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.users.setPermissions(principal, id, body, meta);
  }

  @Post(':id/reset-password')
  @RequirePermissions('users:manage')
  @HttpCode(HttpStatus.OK)
  resetPassword(
    @CurrentPrincipal() principal: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(resetUserPasswordRequestSchema))
    body: ResetUserPasswordRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.users.resetPassword(principal, id, body, meta);
  }
}
