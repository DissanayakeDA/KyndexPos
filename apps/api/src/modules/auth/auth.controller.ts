import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import {
  type ChangePasswordRequest,
  changePasswordRequestSchema,
  type ForgotPasswordRequest,
  forgotPasswordRequestSchema,
  type LoginRequest,
  loginRequestSchema,
  type LogoutRequest,
  logoutRequestSchema,
  type NewPasswordChallengeRequest,
  newPasswordChallengeRequestSchema,
  type RefreshRequest,
  refreshRequestSchema,
  type ResetPasswordRequest,
  resetPasswordRequestSchema,
} from '@kyndex-pos/shared-contracts';
import { type RequestMeta, ReqMeta } from '../../common/http/request-meta';
import {
  AUTH_IP_LIMIT,
  CredentialAttempt,
} from '../../common/throttling/throttling';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { AuthService } from './auth.service';
import { AccessToken, CurrentPrincipal, Public } from './decorators';
import { extractBearerToken } from './guards/jwt-auth.guard';
import type { Principal } from './principal';
import { PrincipalService } from './principal.service';
import { TokenVerifierService } from './token-verifier.service';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokenVerifierService,
    private readonly principals: PrincipalService,
  ) {}

  /** Signs in with email or username. May return a `new_password_required` challenge. */
  @Public()
  @CredentialAttempt()
  @Throttle(AUTH_IP_LIMIT)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(
    @Body(new ZodValidationPipe(loginRequestSchema)) body: LoginRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.auth.login(body, meta);
  }

  /** Completes the first sign-in by replacing the temporary password. */
  @Public()
  @CredentialAttempt()
  @Throttle(AUTH_IP_LIMIT)
  @Post('new-password')
  @HttpCode(HttpStatus.OK)
  newPassword(
    @Body(new ZodValidationPipe(newPasswordChallengeRequestSchema))
    body: NewPasswordChallengeRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.auth.completeNewPassword(body, meta);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  refresh(
    @Body(new ZodValidationPipe(refreshRequestSchema)) body: RefreshRequest,
  ) {
    return this.auth.refresh(body);
  }

  /** Public, because the access token may already have expired. Attributes the logout when it is still valid. */
  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Body(new ZodValidationPipe(logoutRequestSchema)) body: LogoutRequest,
    @Req() req: Request,
    @ReqMeta() meta: RequestMeta,
  ) {
    let principal: Principal | null = null;
    const token = extractBearerToken(req.headers.authorization);
    if (token) {
      try {
        principal = await this.principals.resolve(
          (await this.tokens.verifyAccessToken(token)).sub,
        );
      } catch {
        principal = null;
      }
    }
    await this.auth.logout(body.refreshToken, principal, meta);
  }

  /** Emails a reset code. Always answers 202, so it cannot be used to discover accounts. */
  @Public()
  @CredentialAttempt()
  @Throttle(AUTH_IP_LIMIT)
  @Post('forgot-password')
  @HttpCode(HttpStatus.ACCEPTED)
  async forgotPassword(
    @Body(new ZodValidationPipe(forgotPasswordRequestSchema))
    body: ForgotPasswordRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    await this.auth.forgotPassword(body, meta);
  }

  @Public()
  @CredentialAttempt()
  @Throttle(AUTH_IP_LIMIT)
  @Post('reset-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  async resetPassword(
    @Body(new ZodValidationPipe(resetPasswordRequestSchema))
    body: ResetPasswordRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    await this.auth.resetPassword(body, meta);
  }

  @Post('change-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  async changePassword(
    @CurrentPrincipal() principal: Principal,
    @AccessToken() accessToken: string,
    @Body(new ZodValidationPipe(changePasswordRequestSchema))
    body: ChangePasswordRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    await this.auth.changePassword(principal, accessToken, body, meta);
  }

  /** The signed-in user, their shop and effective permissions. */
  @Get('me')
  me(@CurrentPrincipal() principal: Principal) {
    return this.auth.me(principal);
  }
}
