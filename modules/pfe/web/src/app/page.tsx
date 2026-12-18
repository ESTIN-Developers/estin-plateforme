import { redirect } from 'next/navigation';
import { currentSession } from '../auth/server-session';

/** Accueil : l'espace PFE avec une session, sinon la connexion. */
export default async function RootPage() {
  redirect((await currentSession()) ? '/pfe' : '/connexion');
}
