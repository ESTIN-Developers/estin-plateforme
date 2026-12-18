import { cookies, headers } from 'next/headers';
import { isSecureRequest, webConfig } from './config';
import { readSession, sessionKey, type Session } from './session';

/** Session de la requête en cours, pour les composants serveur (pages, mises en page). */
export async function currentSession(): Promise<Session | null> {
  const secure = isSecureRequest(await headers(), webConfig());
  return readSession(await cookies(), sessionKey(), { secure });
}
