import type { Metadata } from 'next';
import { AccessDenied, Alert, PageHeader } from '../../../components/ui';
import { can, getCurrentUser } from '../../../lib/auth/session';
import { loadReceiptSettings } from '../../../lib/receipt-settings';
import { ReceiptSettingsForm } from './receipt-settings-form';

export const metadata: Metadata = { title: 'Receipt' };

export default async function ReceiptSettingsPage() {
  const user = await getCurrentUser();
  if (!can(user, 'shop-settings:manage')) return <AccessDenied />;
  if (!user.shop)
    return (
      <AccessDenied message="Receipt settings belong to a shop. Its own admin sets them." />
    );
  const settings = await loadReceiptSettings(user.shop.id);
  return (
    <>
      <PageHeader
        title="Receipt"
        description="What your bills and slips show: your logo, name, address, phone and a greeting."
      />
      {settings ? (
        <ReceiptSettingsForm
          settings={settings}
          sampleTime={new Date().toISOString()}
        />
      ) : (
        <Alert tone="error">
          The receipt settings could not be loaded. Try again in a moment.
        </Alert>
      )}
    </>
  );
}
