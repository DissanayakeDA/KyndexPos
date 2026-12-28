import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import {
  type Database,
  type DatabaseExecutor,
  InjectDatabase,
  schema,
} from '@kyndex-pos/api-database';
import {
  type ReceiptSettings,
  type UpdateReceiptSettingsRequest,
} from '@kyndex-pos/shared-contracts';
import { ApiError } from '../../common/errors/api-error';
import type { RequestMeta } from '../../common/http/request-meta';
import { AuditService } from '../audit/audit.service';
import { isSuperAdmin, type Principal } from '../auth/principal';
import { isLogoPicture } from './logo-check';

const { shopReceiptSettings, shops } = schema;

const TEXT_FIELDS = [
  'name',
  'address',
  'phone',
  'greeting',
  'language',
  'itemNames',
] as const;

/** What each shop prints on its bills: logo, name, address, phone, greeting. */
@Injectable()
export class ReceiptSettingsService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  /**
   * A shop's settings, defaults where it has saved none. Shop staff get their
   * own shop's; a super admin names the shop.
   */
  async get(
    principal: Principal,
    requested?: string,
  ): Promise<ReceiptSettings> {
    let shopId: string | null | undefined = principal.shopId;
    if (isSuperAdmin(principal)) shopId = requested;
    else if (requested && requested !== principal.shopId)
      throw ApiError.notFound('Shop not found');
    if (!shopId)
      throw ApiError.badRequest('VALIDATION_FAILED', 'Choose a shop', [
        { path: 'shopId', message: 'Choose a shop' },
      ]);
    const settings = await this.read(this.db, shopId);
    if (!settings) throw ApiError.notFound('Shop not found');
    return settings;
  }

  /** Saves the caller's shop's settings. Only shop admins: a shop's own bills. */
  async update(
    principal: Principal,
    body: UpdateReceiptSettingsRequest,
    meta: RequestMeta,
  ): Promise<ReceiptSettings> {
    const shopId = principal.shopId;
    if (!shopId)
      throw ApiError.forbidden(
        'FORBIDDEN',
        'Receipt settings are set by the shop’s own admin',
      );
    if (body.logo && !isLogoPicture(body.logo))
      throw ApiError.badRequest(
        'VALIDATION_FAILED',
        'The logo is not a picture',
        [{ path: 'logo', message: 'Use a PNG, JPEG or WebP picture' }],
      );

    await this.db.transaction(async (tx) => {
      const before = await this.read(tx, shopId);
      if (!before) throw ApiError.notFound('Shop not found');
      const values = {
        name: body.name,
        address: body.address,
        phone: body.phone,
        greeting: body.greeting,
        language: body.language,
        itemNames: body.itemNames,
        ...(body.logo !== undefined ? { logo: body.logo } : {}),
        updatedAt: new Date(),
      };
      await tx
        .insert(shopReceiptSettings)
        .values({ shopId, ...values })
        .onConflictDoUpdate({
          target: shopReceiptSettings.shopId,
          set: values,
        });

      const changed = TEXT_FIELDS.filter(
        (field) => before[field] !== body[field],
      );
      const logo =
        body.logo === undefined || body.logo === before.logo
          ? undefined
          : body.logo === null
            ? 'removed'
            : before.logo
              ? 'replaced'
              : 'added';
      await this.audit.record(
        {
          action: 'shop.receipt_updated',
          actorId: principal.userId,
          shopId,
          targetType: 'shop',
          targetId: shopId,
          // Which settings changed; never the logo itself.
          metadata: { changed, ...(logo ? { logo } : {}) },
          meta,
        },
        tx,
      );
    });
    return this.get(principal);
  }

  private async read(
    executor: DatabaseExecutor,
    shopId: string,
  ): Promise<ReceiptSettings | null> {
    const [row] = await executor
      .select({
        shopId: shops.id,
        shopName: shops.name,
        name: shopReceiptSettings.name,
        address: shopReceiptSettings.address,
        phone: shopReceiptSettings.phone,
        greeting: shopReceiptSettings.greeting,
        language: shopReceiptSettings.language,
        itemNames: shopReceiptSettings.itemNames,
        logo: shopReceiptSettings.logo,
        updatedAt: shopReceiptSettings.updatedAt,
      })
      .from(shops)
      .leftJoin(shopReceiptSettings, eq(shopReceiptSettings.shopId, shops.id))
      .where(eq(shops.id, shopId))
      .limit(1);
    if (!row) return null;
    return {
      shopId: row.shopId,
      shopName: row.shopName,
      name: row.name ?? '',
      address: row.address ?? '',
      phone: row.phone ?? '',
      greeting: row.greeting ?? '',
      language: row.language ?? 'si',
      itemNames: row.itemNames ?? 'sinhala',
      logo: row.logo ?? null,
      updatedAt: row.updatedAt?.toISOString() ?? null,
    };
  }
}
