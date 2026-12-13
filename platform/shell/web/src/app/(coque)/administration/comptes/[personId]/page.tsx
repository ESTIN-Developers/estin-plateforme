import { EditAccountPage } from '@estin/identity-web/admin';

export default async function Page({ params }: { params: Promise<{ personId: string }> }) {
  return <EditAccountPage personId={(await params).personId} />;
}
