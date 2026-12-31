import { Injectable, Logger } from '@nestjs/common';
import { currentCallerToken } from './caller-token.js';

/** Personne affichée : `name` est `null` si le référentiel ne la connaît pas ou ne répond pas. */
export interface PersonRef {
  id: string;
  name: string | null;
}

export type Lookup = 'found' | 'unknown' | 'unavailable';

/** Noms résolus pour un écran. */
export class People {
  constructor(
    private readonly names: Map<string, string>,
    readonly complete: boolean,
  ) {}

  ref(id: string): PersonRef {
    return { id, name: this.names.get(id) ?? null };
  }

  optional(id: string | null): PersonRef | null {
    return id === null ? null : this.ref(id);
  }
}

const BATCH = 100;
const TIMEOUT_MS = 4_000;
const RESOURCES = [
  { prefix: 'etu-', path: 'students?' },
  { prefix: 'ens-', path: 'teachers?active=true&' },
] as const;

/**
 * Noms des personnes, lus dans le référentiel de P2 à l'affichage et jamais stockés.
 *
 * - Ne lève jamais : personne inconnue, refus (un étudiant ne lit pas la fiche d'un autre) ou panne
 *   donnent `name: null`, et l'écran montre l'identifiant.
 * - Une fiche dont l'`id` n'est pas celui demandé est ignorée : la maquette Prism (port 4010) renvoie la
 *   même fiche d'exemple pour tout identifiant.
 * - `adm-…` et `tst-…` n'ont pas de fiche chez P2 : aucun appel.
 */
@Injectable()
export class DirectoryClient {
  private readonly logger = new Logger('MaterielDirectory');
  private readonly baseUrl = (process.env['CORE_DATA_URL'] ?? 'http://localhost:4010').replace(
    /\/+$/,
    '',
  );

  async resolve(ids: Iterable<string | null>): Promise<People> {
    const wanted = [...new Set([...ids].filter((id): id is string => !!id))];
    const names = new Map<string, string>();
    let complete = true;
    await Promise.all(
      RESOURCES.map(async ({ prefix, path }) => {
        const matching = wanted.filter((id) => id.startsWith(prefix));
        complete = (await this.fill(path, matching, names)) && complete;
        // P2 omet par défaut les enseignants qui ne sont plus en activité : second appel pour eux.
        const inactive = matching.filter((id) => !names.has(id));
        if (prefix === 'ens-' && complete && inactive.length > 0) {
          complete = (await this.fill('teachers?active=false&', inactive, names)) && complete;
        }
      }),
    );
    return new People(names, complete);
  }

  /** Vérification d'un identifiant avant l'ajout d'un membre. */
  async lookup(id: string): Promise<{ person: PersonRef; status: Lookup }> {
    const people = await this.resolve([id]);
    const person = people.ref(id);
    if (person.name !== null) return { person, status: 'found' };
    const served = RESOURCES.some(({ prefix }) => id.startsWith(prefix));
    return { person, status: served && !people.complete ? 'unavailable' : 'unknown' };
  }

  private async fill(path: string, ids: string[], names: Map<string, string>): Promise<boolean> {
    let complete = true;
    for (let start = 0; start < ids.length; start += BATCH) {
      const batch = ids.slice(start, start + BATCH);
      const found = await this.get(`${path}ids=${batch.join(',')}&pageSize=${BATCH}`);
      if (!found) complete = false;
      for (const item of found ?? []) {
        if (batch.includes(item.id)) names.set(item.id, `${item.firstName} ${item.lastName}`);
      }
    }
    return complete;
  }

  private async get(
    path: string,
  ): Promise<{ id: string; firstName: string; lastName: string }[] | undefined> {
    const token = currentCallerToken();
    try {
      const response = await fetch(`${this.baseUrl}/api/v1/core-data/${path}`, {
        headers: { accept: 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) {
        await response.body?.cancel();
        // 403 : règle de portée de P2 (jeton étudiant), pas une panne.
        if (response.status !== 403) this.logger.warn(`Référentiel : réponse ${response.status}.`);
        return undefined;
      }
      const body = (await response.json()) as { data?: unknown };
      return Array.isArray(body.data) ? (body.data as never) : undefined;
    } catch (error) {
      this.logger.warn(`Référentiel injoignable : ${(error as Error).message}`);
      return undefined;
    }
  }
}
