import { AccountsPage } from '@estin/identity-web/admin';

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  return <AccountsPage searchParams={await searchParams} />;
}
