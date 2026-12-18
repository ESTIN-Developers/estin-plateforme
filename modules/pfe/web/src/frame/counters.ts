import { parseCounters, type Counters } from './menu';

const COUNTERS_TIMEOUT_MS = 3_000;

/**
 * Nombres du menu, lus côté serveur avec le jeton de la session. Facultatifs : API injoignable,
 * lente ou en erreur, le menu s'affiche sans nombres (jamais un nombre faux).
 */
export async function loadCounters(
  apiUrl: string,
  accessToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Counters> {
  try {
    const response = await fetchImpl(`${apiUrl}/api/v1/pfe/dashboard/counters`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(COUNTERS_TIMEOUT_MS),
    });
    return response.ok ? parseCounters(await response.json()) : {};
  } catch {
    return {};
  }
}
