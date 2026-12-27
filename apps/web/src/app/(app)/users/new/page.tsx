import type { Metadata } from 'next';
import Link from 'next/link';
import type {
  Paginated,
  Role,
  ShopSummary,
} from '@kyndex-pos/shared-contracts';
import { AccessDenied, PageHeader } from '../../../../components/ui';
import { apiFetch } from '../../../../lib/api/client';
import { can, getCurrentUser } from '../../../../lib/auth/session';
import { NewUserForm } from './new-user-form';

export const metadata: Metadata = { title: 'Add staff' };

export default async function NewUserPage() {
  const user = await getCurrentUser();
  if (!can(user, 'users:manage')) return <AccessDenied />;

  const isPlatform = user.shop === null;
  const roles: Role[] = isPlatform
    ? ['admin', 'cashier', 'super_admin']
    : ['cashier', 'admin'];
  const shops = isPlatform
    ? (
        await apiFetch<Paginated<ShopSummary>>('/api/v1/shops', {
          query: { status: 'active', pageSize: 100 },
        })
      ).items
    : [];

  return (
    <>
      <PageHeader
        title="Add staff"
        description={
          isPlatform
            ? 'Create a user for any shop, or another super admin.'
            : `Add a user to ${user.shop?.name}.`
        }
        actions={
          <Link href="/users" className="button button--secondary">
            Cancel
          </Link>
        }
      />
      <div className="card" style={{ maxWidth: 760 }}>
        <div className="card__body">
          <NewUserForm
            roles={roles}
            shops={shops.map(({ id, name }) => ({ id, name }))}
          />
        </div>
      </div>
    </>
  );
}
