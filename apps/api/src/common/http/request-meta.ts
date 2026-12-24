import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/** Who and where a request came from. Stored with audit entries. */
export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
}

export function requestMetaFrom(req: Request): RequestMeta {
  const requestId = (req as Request & { id?: unknown }).id;
  return {
    // Honours X-Forwarded-For only when TRUST_PROXY allows it.
    ip: req.ip ?? null,
    userAgent: req.get('user-agent')?.slice(0, 512) ?? null,
    requestId: typeof requestId === 'string' ? requestId : null,
  };
}

/** Injects the `RequestMeta` of the current request. */
export const ReqMeta = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): RequestMeta =>
    requestMetaFrom(ctx.switchToHttp().getRequest<Request>()),
);
