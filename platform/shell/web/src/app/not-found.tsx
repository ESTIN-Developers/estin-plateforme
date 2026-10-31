import Link from 'next/link';
import { PageHeader } from '@estin/shell-ui';
import { ShellFrame } from '../components/shell-frame';
import { navigation } from '../modules';

/** Adresse hors de toute mise en page (rendue sous la racine seule) : apporte la sienne. */
export default function NotFound() {
  return (
    <ShellFrame navigation={navigation()}>
      <PageHeader
        title="Page introuvable"
        description="Cette adresse ne correspond à aucune page."
      />
      <Link href="/">Retour à l&apos;accueil</Link>
    </ShellFrame>
  );
}
