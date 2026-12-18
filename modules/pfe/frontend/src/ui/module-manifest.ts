import type { ComponentType } from 'react';

/** Paramètres reçus par une page : segments `:param` du chemin. */
export interface ModulePageProps {
  params: Record<string, string>;
}

/** Valeur de `ModulePage.roles` d'une page ouverte à tout rôle du module (accueil, avis). */
export const ANY_ROLE = 'any';

export interface ModulePage {
  /** Chemin relatif au module : `''` (accueil), `etudiant/sujets`, `etudiant/sujets/:ref`. */
  path: string;
  /** Titre de l'onglet du navigateur. */
  title: string;
  component: ComponentType<ModulePageProps>;
  /**
   * Rôles de la plateforme qui ouvrent la page (un seul suffit), ou `ANY_ROLE` : tout rôle du
   * module. Obligatoire (M-4) : une page qui ne déclare rien n'est pas ouverte par défaut.
   * L'application affiche « Accès refusé » aux autres, sans rendre la page (ni données, ni
   * actions) ; l'API vérifie de toute façon les droits de chaque appel.
   */
  roles: readonly string[] | typeof ANY_ROLE;
}

/** Pages du module, affichées par l'application web sous `/<id>/<path>`. */
export interface ModuleManifest {
  /** Identifiant du module = nom du dossier `modules/<id>` = préfixe d'API. */
  id: string;
  /** Libellé du module, en français. */
  label: string;
  description?: string;
  pages: ModulePage[];
}

const MODULE_ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/** Déclare un module en vérifiant sa cohérence dès le chargement. */
export function defineModule(manifest: ModuleManifest): ModuleManifest {
  if (!MODULE_ID.test(manifest.id)) {
    throw new Error(
      `Identifiant de module invalide\u00a0: «\u00a0${manifest.id}\u00a0» (kebab-case attendu).`,
    );
  }
  for (const page of manifest.pages) {
    if (!declaresRoles(page)) {
      throw new Error(
        `La page «\u00a0${normalize(page.path)}\u00a0» du module «\u00a0${manifest.id}\u00a0» ne déclare pas ses rôles (liste non vide ou ANY_ROLE).`,
      );
    }
  }
  const paths = manifest.pages.map((p) => normalize(p.path));
  if (new Set(paths).size !== paths.length) {
    throw new Error(
      `Le module «\u00a0${manifest.id}\u00a0» déclare deux pages avec le même chemin.`,
    );
  }
  return manifest;
}

/**
 * La personne (ses rôles) peut-elle ouvrir la page ? Un des rôles déclarés suffit (N-1). Une page
 * sans déclaration valable (contournement du type) reste fermée.
 */
export function pageAllows(page: ModulePage, roles: readonly string[]): boolean {
  if (page.roles === ANY_ROLE) return true;
  return Array.isArray(page.roles) && page.roles.some((role) => roles.includes(role));
}

function declaresRoles(page: ModulePage): boolean {
  return page.roles === ANY_ROLE || (Array.isArray(page.roles) && page.roles.length > 0);
}

/**
 * Trouve la page correspondant aux segments demandés (`['etudiant', 'sujets', 'PFE-2027-014']` →
 * `etudiant/sujets/:ref`). La première page déclarée qui correspond l'emporte. Un paramètre qui ne
 * se décode pas (`%` seul : Next a déjà décodé `%25`) ne correspond à rien : page introuvable.
 */
export function matchModulePage(
  manifest: ModuleManifest,
  segments: string[],
): { page: ModulePage; params: Record<string, string> } | undefined {
  for (const page of manifest.pages) {
    const pattern = normalize(page.path).split('/').filter(Boolean);
    if (pattern.length !== segments.length) continue;

    const params: Record<string, string> = {};
    const matches = pattern.every((part, index) => {
      const segment = segments[index] ?? '';
      if (part.startsWith(':')) {
        const value = decodeSegment(segment);
        if (value === undefined) return false;
        params[part.slice(1)] = value;
        return true;
      }
      return part === segment;
    });
    if (matches) return { page, params };
  }
  return undefined;
}

function decodeSegment(segment: string): string | undefined {
  try {
    return decodeURIComponent(segment);
  } catch {
    return undefined;
  }
}

function normalize(path: string): string {
  return path.replace(/^\/+|\/+$/g, '');
}
