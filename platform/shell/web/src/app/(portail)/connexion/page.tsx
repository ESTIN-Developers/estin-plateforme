import type { Metadata } from 'next';
import { LoginForm } from '@estin/identity-web/components';

export const metadata: Metadata = { title: 'Connexion' };

/** Connexion avec l'adresse @estin.dz (P1, A1-01). */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { erreur, retour } = await searchParams;
  return (
    <div className="portal-container portal-login">
      <LoginForm error={erreur} returnTo={retour} />
    </div>
  );
}
