import { HttpException, HttpStatus } from '@nestjs/common';
import type { ApiErrorBody, ApiErrorCode } from '@kyndex-pos/shared-contracts';

const STATUS_TEXT: Partial<Record<number, string>> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  429: 'Too Many Requests',
  502: 'Bad Gateway',
};

/** HTTP error with a machine-readable `code`, in the shape documented by `ApiErrorBody`. */
export class ApiError extends HttpException {
  constructor(
    status: HttpStatus,
    readonly code: ApiErrorCode,
    message: string,
    details?: unknown,
    options?: { cause?: unknown },
  ) {
    const body: ApiErrorBody = {
      statusCode: status,
      error: STATUS_TEXT[status] ?? 'Error',
      message,
      code,
      ...(details === undefined ? {} : { details }),
    };
    super(body, status, options);
  }

  static badRequest(code: ApiErrorCode, message: string, details?: unknown) {
    return new ApiError(HttpStatus.BAD_REQUEST, code, message, details);
  }

  static unauthorized(
    code: ApiErrorCode = 'UNAUTHENTICATED',
    message = 'Authentication required',
  ) {
    return new ApiError(HttpStatus.UNAUTHORIZED, code, message);
  }

  static forbidden(
    code: ApiErrorCode = 'FORBIDDEN',
    message = 'You do not have access to this resource',
  ) {
    return new ApiError(HttpStatus.FORBIDDEN, code, message);
  }

  static notFound(message = 'Not found') {
    return new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', message);
  }

  static conflict(code: ApiErrorCode, message: string) {
    return new ApiError(HttpStatus.CONFLICT, code, message);
  }
}
