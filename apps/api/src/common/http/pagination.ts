import type { PaginationQuery } from '@kyndex-pos/shared-contracts';

export function toLimitOffset({ page, pageSize }: PaginationQuery) {
  return { limit: pageSize, offset: (page - 1) * pageSize };
}
