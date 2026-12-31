import type { Type } from '@nestjs/common';
import { HelloModule } from '@estin/hello-backend';
import { PfeModule } from '@estin/pfe-backend';
import { PfeStagesModule } from '@estin/pfe-stages-backend';
import { MaterielModule } from '@estin/materiel-backend';
// estin:module-imports — `pnpm module:creer` ajoute les imports au-dessus de cette ligne.

/**
 * Registre des modules métier servis par l'application hôte.
 * Ajouter un module ici = une ligne d'import + une entrée de liste (PR relue par P3).
 */
export const BUSINESS_MODULES: Type<unknown>[] = [
  HelloModule,
  PfeModule,
  PfeStagesModule,
  MaterielModule,
  // estin:module-list — `pnpm module:creer` ajoute les modules au-dessus de cette ligne.
];
