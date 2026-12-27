import { type PipeTransform } from '@nestjs/common';
import type { z } from 'zod';
import { ApiError } from '../errors/api-error';

/**
 * Validates and transforms a request part with a zod schema (usually from
 * `@kyndex-pos/shared-contracts`, so the web app validates with the same rules).
 *
 * ```ts
 * @Post() create(@Body(new ZodValidationPipe(createUserRequestSchema)) body: CreateUserRequest) {}
 * ```
 */
export class ZodValidationPipe<
  TSchema extends z.ZodType,
> implements PipeTransform {
  constructor(private readonly schema: TSchema) {}

  transform(value: unknown): z.output<TSchema> {
    const result = this.schema.safeParse(value ?? {});
    if (result.success) return result.data;

    const issues = result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    throw ApiError.badRequest(
      'VALIDATION_FAILED',
      issues[0]?.message ?? 'Invalid request',
      issues,
    );
  }
}
