import type { Metadata } from 'next';
import Link from 'next/link';
import { AccessDenied, PageHeader } from '../../../../components/ui';
import { can, getCurrentUser } from '../../../../lib/auth/session';
import { NewShopForm } from './new-shop-form';

export const metadata: Metadata = { title: 'Add shop' };

export default async function NewShopPage() {
  const user = await getCurrentUser();
  if (!can(user, 'shops:manage')) return <AccessDenied />;
  return (
    <>
      <PageHeader
        title="Add shop"
        description="Creates the shop and invites its first admin by email."
        actions={
          <Link href="/shops" className="button button--secondary">
            Cancel
          </Link>
        }
      />
      <div className="card" style={{ maxWidth: 640 }}>
        <div className="card__body">
          <NewShopForm />
        </div>
      </div>
    </>
  );
}
