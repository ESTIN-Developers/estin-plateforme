import { useSyncExternalStore } from 'react';

/**
 * Navigation entre les pages du module. La coque ne donne aux modules ni composant de lien ni
 * routeur, et ne passe aux pages que les segments `:param` du chemin (`ModulePageProps`) : les liens
 * sont des `<a href>` (rechargement complet), et la requête de l'adresse (`?sujet=…`) se lit ici.
 */

/** Ouvre une page du module (après une action : enregistrement, suppression, recherche par cote). */
export function navigateTo(href: string): void {
  window.location.assign(href);
}

/**
 * Écrit les filtres d'une liste dans la requête de l'adresse (valeurs vides omises), sans recharger
 * la page ni ajouter d'entrée à l'historique : recharger la page ou partager le lien garde la liste
 * telle qu'elle est affichée. La page lit ces filtres au chargement (`useLocationSearch`).
 */
export function replaceLocationSearch(params: Record<string, string | undefined>): void {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) search.set(key, value);
  const text = search.toString();
  const { pathname, hash } = window.location;
  window.history.replaceState(
    window.history.state,
    '',
    `${pathname}${text ? `?${text}` : ''}${hash}`,
  );
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange);
  return () => window.removeEventListener('popstate', onChange);
}

/**
 * Requête de l'adresse courante (`?sujet=PFE-2027-014`), ou `null` au rendu serveur, qui ne la connaît
 * pas : le premier rendu du navigateur reprend `null` (pas d'écart à l'hydratation), puis la page se
 * redessine avec la requête. La page traite `null` comme « en cours de chargement ».
 */
export function useLocationSearch(): URLSearchParams | null {
  const search = useSyncExternalStore(
    subscribe,
    () => window.location.search,
    () => null,
  );
  return search === null ? null : new URLSearchParams(search);
}
