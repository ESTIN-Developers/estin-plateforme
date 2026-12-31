import type { ModuleManifest, NavItem } from '@estin/shell-ui';
import { helloModule } from '@estin/hello-frontend';
import { pfeModule } from '@estin/pfe-frontend';
import { pfeStagesModule } from '@estin/pfe-stages-frontend';
import { litanModule } from '@estin/litan-frontend';
import { pfeGisModule } from '@estin/pfe-gis-frontend';
// estin:module-imports — `pnpm module:creer` ajoute les imports au-dessus de cette ligne.

/**
 * Registre des modules affichés par la coque (menu + pages sous /<id>).
 * Le paquet du module doit aussi figurer dans les dépendances de package.json
 * (fait par `pnpm module:creer`).
 */
export const MODULES: ModuleManifest[] = [
  pfeStagesModule,
  litanModule,
  pfeGisModule,
  helloModule,
  pfeModule,
  // estin:module-list — `pnpm module:creer` ajoute les modules au-dessus de cette ligne.
];

export function findModule(id: string): ModuleManifest | undefined {
  return MODULES.find((m) => m.id === id);
}

export function navigation(modules: ModuleManifest[] = MODULES): NavItem[] {
  return [
    { href: '/', label: 'Accueil' },
    ...modules
      .map((m) => ({ href: `/${m.id}`, label: m.label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'fr')),
  ];
}
