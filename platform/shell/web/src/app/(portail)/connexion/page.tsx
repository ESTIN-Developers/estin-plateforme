import type { Metadata } from 'next';
import Link from 'next/link';
import { Alert } from '@estin/shell-ui';

export const metadata: Metadata = { title: 'Connexion' };

/** Point d'entrée de la connexion : le flux PKCE de P1 (client `estin-shell`) partira d'ici. */
export default function LoginPage() {
  return (
    <div className="portal-container portal-login">
      <h1 className="portal-section-title">Connexion</h1>
      <Alert tone="info" title="Bientôt disponible">
        La connexion avec le compte ESTIN arrive au prochain sprint, avec le service d&apos;identité
        de la plateforme.
      </Alert>
      <Link href="/">Retour à l&apos;accueil</Link>
    </div>
  );
}
