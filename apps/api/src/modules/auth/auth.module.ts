import { Global, Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { CognitoService } from './cognito/cognito.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { PermissionsGuard } from './guards/permissions.guard';
import { PrincipalService } from './principal.service';
import { TokenVerifierService } from './token-verifier.service';

/**
 * Authentication (Cognito) and authorization (RBAC from Postgres).
 * The guards are registered globally in AppModule, so every route is protected
 * unless marked `@Public()`.
 */
@Global()
@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    CognitoService,
    TokenVerifierService,
    PrincipalService,
    JwtAuthGuard,
    PermissionsGuard,
  ],
  exports: [
    CognitoService,
    TokenVerifierService,
    PrincipalService,
    JwtAuthGuard,
    PermissionsGuard,
  ],
})
export class AuthModule {}
