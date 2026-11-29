import type { Metadata } from 'next';
import { requireUser } from '@estin/identity-web/next';
import { AccountHome } from '@estin/identity-web/components';

export const metadata: Metadata = { title: 'Mon espace' };

export default async function EspacePage() {
  return <AccountHome user={await requireUser('/espace')} />;
}
