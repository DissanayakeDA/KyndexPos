import { eq } from 'drizzle-orm';
import { type DatabaseExecutor, schema } from '@kyndex-pos/api-database';
import { ApiError } from '../../common/errors/api-error';
import { isSuperAdmin, type Principal } from '../auth/principal';

/**
 * The shop a catalogue change applies to. Shop staff always act on their own
 * shop; a super admin, who has no shop, must name one.
 */
export function resolveWriteShopId(
  principal: Principal,
  requested: string | undefined,
): string {
  if (!isSuperAdmin(principal)) {
    if (requested && requested !== principal.shopId) {
      throw ApiError.forbidden(
        'FORBIDDEN',
        'You can only change your own shop',
      );
    }
    if (!principal.shopId) throw ApiError.forbidden();
    return principal.shopId;
  }
  if (!requested) {
    throw ApiError.badRequest('VALIDATION_FAILED', 'Choose a shop', [
      { path: 'shopId', message: 'Choose a shop' },
    ]);
  }
  return requested;
}

/** The shop to filter a list by: the caller's own, or for a super admin, any or none. */
export function readShopFilter(
  principal: Principal,
  requested: string | undefined,
): string | undefined {
  return isSuperAdmin(principal) ? requested : (principal.shopId ?? undefined);
}

/** A super admin may name any shop id, so check it exists before writing to it. */
export async function assertShopExists(
  db: DatabaseExecutor,
  shopId: string,
): Promise<void> {
  const [shop] = await db
    .select({ id: schema.shops.id })
    .from(schema.shops)
    .where(eq(schema.shops.id, shopId))
    .limit(1);
  if (!shop) {
    throw ApiError.badRequest('VALIDATION_FAILED', 'Shop not found', [
      { path: 'shopId', message: 'Shop not found' },
    ]);
  }
}

/** Cost prices are shown only to people who manage products. */
export function canSeeCost(principal: Principal): boolean {
  return principal.permissions.has('products:manage');
}

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}
