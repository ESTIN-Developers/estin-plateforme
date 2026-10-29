import type { ComponentType } from 'react';

/** Paramètres reçus par une page de module : segments `:param` du chemin. */
export interface ModulePageProps {
  params: Record<string, string>;
}

export interface ModulePage {
  /** Chemin relatif au module : `''` (accueil), `offres`, `offres/:id`. */
  path: string;
  /** Titre de l'onglet du navigateur. */
  title: string;
  component: ComponentType<ModulePageProps>;
}

/**
 * Ce qu'un module frontend déclare à la coque. La coque l'affiche sous `/<id>/<path>`
 * et ajoute `label` au menu principal.
 */
export interface ModuleManifest {
  /** Identifiant du module = nom du dossier `modules/<id>` = préfixe d'API. */
  id: string;
  /** Libellé du menu, en français. */
  label: string;
  description?: string;
  pages: ModulePage[];
}

const MODULE_ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/** Déclare un module en vérifiant sa cohérence dès le chargement. */
export function defineModule(manifest: ModuleManifest): ModuleManifest {
  if (!MODULE_ID.test(manifest.id)) {
    throw new Error(`Identifiant de module invalide : « ${manifest.id} » (kebab-case attendu).`);
  }
  const paths = manifest.pages.map((p) => normalize(p.path));
  if (new Set(paths).size !== paths.length) {
    throw new Error(`Le module « ${manifest.id} » déclare deux pages avec le même chemin.`);
  }
  return manifest;
}

/** Trouve la page correspondant aux segments demandés (`['offres', '42']` → `offres/:id`). */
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
        params[part.slice(1)] = decodeURIComponent(segment);
        return true;
      }
      return part === segment;
    });
    if (matches) return { page, params };
  }
  return undefined;
}

function normalize(path: string): string {
  return path.replace(/^\/+|\/+$/g, '');
}
