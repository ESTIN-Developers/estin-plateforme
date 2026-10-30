import Link from 'next/link';
import { PageHeader } from '@estin/shell-ui';

/** Module ou page de module inconnus : rendue dans la mise en page de la coque. */
export default function ModuleNotFound() {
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
