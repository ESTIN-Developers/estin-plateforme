/**
 * Appels facultatifs d'une page : leur échec ne masque pas les données principales (la page
 * s'affiche, et dit ce qui manque là où la donnée aurait servi).
 */

export type Settled<T> = { ok: true; value: T } | { ok: false; error: unknown };

/** Valeur ou erreur de l'appel, sans jamais rejeter. */
export function settle<T>(promise: Promise<T>): Promise<Settled<T>> {
  return Promise.resolve(promise).then(
    (value): Settled<T> => ({ ok: true, value }),
    (error: unknown): Settled<T> => ({ ok: false, error }),
  );
}

/** Donnée d'appoint : `null` si l'appel échoue. */
export function optional<T>(promise: Promise<T>): Promise<T | null> {
  return Promise.resolve(promise).then(
    (value) => value,
    () => null,
  );
}
