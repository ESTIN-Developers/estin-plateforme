import Link from 'next/link';
import { PageHeader } from '@estin/shell-ui';

export default function NotFound() {
  return (
    <>
      <PageHeader
        title="Page introuvable"
        description="Cette adresse ne correspond à aucune page."
      />
      <Link href="/">Retour à l&apos;accueil</Link>
    </>
  );
}
