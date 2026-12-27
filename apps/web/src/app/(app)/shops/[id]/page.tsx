import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ShopSummary } from '@kyndex-pos/shared-contracts';
import {
  AccessDenied,
  Alert,
  formatDateTime,
  PageHeader,
  StatusBadge,
} from '../../../../components/ui';
import { apiFetch, ApiRequestError } from '../../../../lib/api/client';
import { can, getCurrentUser } from '../../../../lib/auth/session';
import { RenameShopForm, ShopStatusForm } from './shop-forms';

export const metadata: Metadata = { title: 'Shop' };

export default async function ShopPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const user = await getCurrentUser();
  if (!can(user, 'shops:read')) return <AccessDenied />;

  const { id } = await params;
  const { created } = await searchParams;
  let shop: ShopSummary;
  try {
    shop = await apiFetch<ShopSummary>(
      `/api/v1/shops/${encodeURIComponent(id)}`,
    );
  } catch (error) {
    if (
      error instanceof ApiRequestError &&
      (error.status === 404 || error.status === 400)
    )
      notFound();
    throw error;
  }
  const canManage = can(user, 'shops:manage');

  return (
    <>
      <PageHeader
        title={shop.name}
        description={<StatusBadge status={shop.status} />}
        actions={
          <>
            {can(user, 'users:read') ? (
              <Link
                href={`/users?shopId=${shop.id}`}
                className="button button--secondary"
              >
                View staff
              </Link>
            ) : null}
            <Link href="/shops" className="button button--secondary">
              All shops
            </Link>
          </>
        }
      />
      <div className="stack">
        {created ? (
          <Alert tone="success">
            Shop created. The owner has been emailed an invitation.
          </Alert>
        ) : null}
        <div className="card">
          <div className="card__header">
            <h2>Details</h2>
          </div>
          <div className="card__body">
            <dl className="details">
              <dt>Shop code</dt>
              <dd className="mono">{shop.slug}</dd>
              <dt>Staff</dt>
              <dd>{shop.userCount}</dd>
              <dt>Created</dt>
              <dd>{formatDateTime(shop.createdAt)}</dd>
            </dl>
          </div>
        </div>
        {canManage ? (
          <>
            <div className="card">
              <div className="card__header">
                <h2>Name</h2>
              </div>
              <div className="card__body">
                <RenameShopForm shopId={shop.id} name={shop.name} />
              </div>
            </div>
            <div className="card">
              <div className="card__header">
                <h2>Shop access</h2>
              </div>
              <div className="card__body">
                <ShopStatusForm shopId={shop.id} status={shop.status} />
              </div>
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}
